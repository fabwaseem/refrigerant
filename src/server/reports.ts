import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { evidenceFile, project, reportingPeriod } from "@/db/schema";
import { getStorage } from "@/lib/storage";
import { createTarGz, toCsv, type TarEntry } from "@/lib/tar";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/auth/permissions";
import { projectMassBalance, periodReadiness } from "./mass-balance";

/**
 * Reports and the verification package — Phase 7, REQ-79.
 *
 * The package is what a reviewer with no database access actually receives, so the
 * rule it is built under is: **nothing in it is asserted, everything is extracted**.
 * Every figure comes from the same queries the screens use, and the evidence files are
 * the bytes from storage, re-hashed at packaging time rather than trusted from the
 * row that describes them.
 *
 * A package that cannot verify its own evidence says so in the manifest instead of
 * being quietly incomplete.
 */

export type ReportKey =
  | "recoveries"
  | "containers"
  | "movements"
  | "samples"
  | "shipments"
  | "destruction"
  | "exceptions"
  | "evidence"
  | "audit";

type ReportDefinition = {
  title: string;
  detail: string;
  columns: string[];
  query: (projectId: string) => Promise<Record<string, unknown>[]>;
};

async function rows(query: ReturnType<typeof sql>): Promise<Record<string, unknown>[]> {
  const result = await db.execute(query);
  return result.rows as unknown as Record<string, unknown>[];
}

/**
 * The export set required by plan §15.
 *
 * Written as SQL rather than assembled from the read models, because an export is a
 * flat extract and shaping it through view models would mean two definitions of what
 * "the recovery register" contains.
 */
export const REPORTS: Record<ReportKey, ReportDefinition> = {
  recoveries: {
    title: "Recovery register",
    detail:
      "Every recovery event with technician, equipment, site, refrigerant, quantity and status.",
    columns: [
      "reference", "status", "recovered_at", "site", "equipment", "technician",
      "refrigerant", "quantity_kg", "container", "activity", "evidence_files",
      "attested", "material_event",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT r.recovery_reference AS reference, r.status,
               r.recovery_completed_at AS recovered_at,
               cp.name AS site, e.equipment_reference AS equipment,
               t.full_name AS technician, g.refrigerant_code AS refrigerant,
               r.quantity_recovered AS quantity_kg, c.container_code AS container,
               r.activity,
               (SELECT count(*) FROM evidence_file ev
                 WHERE ev.entity_type = 'recovery_event' AND ev.entity_id = r.id
                   AND ev.status = 'active') AS evidence_files,
               EXISTS (SELECT 1 FROM attestation a WHERE a.recovery_event_id = r.id) AS attested,
               me.event_reference AS material_event
        FROM recovery_event r
        LEFT JOIN collection_point cp ON cp.id = r.collection_point_id
        LEFT JOIN equipment e ON e.id = r.equipment_id
        LEFT JOIN technician t ON t.id = r.technician_id
        LEFT JOIN refrigerant g ON g.id = r.refrigerant_id
        LEFT JOIN container c ON c.id = r.destination_container_id
        LEFT JOIN material_event me ON me.id = r.material_event_id
        WHERE r.project_id = ${projectId}::uuid
        ORDER BY r.recovery_completed_at
      `),
  },

  containers: {
    title: "Container register",
    detail: "Identity, tare, capacity and the balance derived from the movement ledger.",
    columns: [
      "container_code", "container_type", "serial_number", "tare_kg", "capacity_kg",
      "balance_kg", "status", "location", "commissioned",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT c.container_code, c.container_type, c.serial_number,
               c.tare_weight AS tare_kg, c.maximum_capacity AS capacity_kg,
               container_balance(c.id) AS balance_kg, c.status,
               cp.name AS location, c.commissioning_date AS commissioned
        FROM container c
        LEFT JOIN collection_point cp ON cp.id = c.current_location_id
        WHERE c.project_id = ${projectId}::uuid
        ORDER BY c.container_code
      `),
  },

  movements: {
    title: "Movement ledger",
    detail:
      "Every posted movement line — the primitive every balance and lineage answer is derived from.",
    columns: [
      "event_reference", "event_type", "occurred_at", "line", "source", "destination",
      "quantity_kg", "loss_kg", "loss_reason", "recovery_reference", "operator",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT e.event_reference, e.event_type, e.occurred_at,
               m.line_number AS line,
               src.container_code AS source, dst.container_code AS destination,
               m.quantity AS quantity_kg, m.loss_quantity AS loss_kg, m.loss_reason,
               rec.recovery_reference,
               COALESCE(e.operator_name, u.name) AS operator
        FROM material_movement m
        JOIN material_event e ON e.id = m.event_id
        LEFT JOIN container src ON src.id = m.source_container_id
        LEFT JOIN container dst ON dst.id = m.destination_container_id
        LEFT JOIN recovery_event rec ON rec.id = m.recovery_event_id
        LEFT JOIN "user" u ON u.id = e.performed_by
        WHERE e.project_id = ${projectId}::uuid
          AND e.status = 'posted' AND e.voided_at IS NULL
        ORDER BY e.occurred_at, m.line_number
      `),
  },

  samples: {
    title: "Samples and laboratory analyses",
    detail: "Chain of custody per sample, with the accepted composition and derived figures.",
    columns: [
      "sample_reference", "container", "seal_reference", "sampled_at", "method",
      "laboratory", "sample_status", "analysis_version", "analysis_status",
      "report_number", "effective_gwp", "eligible_mass_percent", "composition",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT s.sample_reference, c.container_code AS container, s.seal_reference,
               s.sampled_at, s.sampling_method AS method,
               COALESCE(o.trading_name, o.legal_name) AS laboratory,
               s.status AS sample_status,
               la.version AS analysis_version, la.result_status AS analysis_status,
               la.laboratory_report_number AS report_number,
               la.effective_gwp, la.eligible_mass_percent,
               (SELECT string_agg(lc.species_code || ' ' || lc.concentration_percent || '%', '; '
                                  ORDER BY lc.concentration_percent DESC)
                  FROM lab_component lc WHERE lc.lab_analysis_id = la.id) AS composition
        FROM sample s
        LEFT JOIN container c ON c.id = s.source_container_id
        LEFT JOIN organisation o ON o.id = s.laboratory_organisation_id
        LEFT JOIN lab_analysis la ON la.sample_id = s.id
        WHERE s.project_id = ${projectId}::uuid
        ORDER BY s.sampled_at, la.version
      `),
  },

  shipments: {
    title: "Shipments",
    detail: "Dispatch and receipt weights per container — the transport reconciliation.",
    columns: [
      "shipment_reference", "status", "destination_facility", "transporter",
      "transport_document", "dispatch_date", "receipt_date", "container",
      "dispatch_net_kg", "received_net_kg", "variance_kg",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT sh.shipment_reference, sh.status,
               f.facility_name AS destination_facility,
               COALESCE(o.trading_name, o.legal_name) AS transporter,
               sh.transport_document_reference AS transport_document,
               sh.dispatch_date, sh.receipt_date,
               c.container_code AS container,
               l.dispatch_net_weight AS dispatch_net_kg,
               l.received_net_weight AS received_net_kg,
               (l.dispatch_net_weight - l.received_net_weight) AS variance_kg
        FROM shipment sh
        JOIN shipment_line l ON l.shipment_id = sh.id
        JOIN container c ON c.id = l.container_id
        LEFT JOIN destruction_facility f ON f.id = sh.destination_facility_id
        LEFT JOIN organisation o ON o.id = sh.transporter_organisation_id
        WHERE sh.project_id = ${projectId}::uuid
        ORDER BY sh.created_at, c.container_code
      `),
  },

  destruction: {
    title: "Destruction events",
    detail: "Feed, eligible and destroyed together, with the certificate and permit behind them.",
    columns: [
      "destruction_reference", "status", "destruction_date", "facility", "permit_reference",
      "permit_expiry", "technology", "dre", "batch_reference", "feed_kg", "eligible_kg",
      "destroyed_kg", "residual_kg", "certificate_reference", "eligibility_basis",
      "approved_at", "locked_at",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT d.destruction_reference, d.status, d.destruction_date,
               f.facility_name AS facility, f.permit_reference, f.permit_expiry,
               f.destruction_technology AS technology, f.dre,
               d.batch_reference, d.feed_quantity AS feed_kg,
               d.eligible_quantity AS eligible_kg, d.destroyed_quantity AS destroyed_kg,
               d.residual_quantity AS residual_kg, d.certificate_reference,
               s.sample_reference AS eligibility_basis,
               d.approved_at, d.locked_at
        FROM destruction_event d
        LEFT JOIN destruction_facility f ON f.id = d.destruction_facility_id
        LEFT JOIN lab_analysis la ON la.id = d.lab_analysis_id
        LEFT JOIN sample s ON s.id = la.sample_id
        WHERE d.project_id = ${projectId}::uuid
        ORDER BY d.destruction_date
      `),
  },

  exceptions: {
    title: "Exceptions",
    detail: "Every discrepancy raised, and how each one was resolved.",
    columns: [
      "exception_reference", "exception_type", "severity", "affected", "description",
      "detected_at", "status", "resolution_type", "resolution_note", "resolved_at",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT exception_reference, exception_type, severity,
               affected_entity_label AS affected, description, detected_at,
               status, resolution_type, resolution_note, resolved_at
        FROM exception
        WHERE project_id = ${projectId}::uuid
        ORDER BY detected_at
      `),
  },

  evidence: {
    title: "Evidence index",
    detail: "Every file on record, with the SHA-256 a reviewer can re-compute.",
    columns: [
      "document_type", "entity_type", "entity_id", "filename", "mime_type",
      "size_bytes", "checksum_sha256", "version", "uploaded_by", "uploaded_at", "status",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT document_type, entity_type, entity_id, filename, mime_type,
               file_size AS size_bytes, checksum_sha256, version,
               uploaded_by_name AS uploaded_by, uploaded_at, status
        FROM evidence_file
        WHERE project_id = ${projectId}::uuid
        ORDER BY uploaded_at
      `),
  },

  audit: {
    title: "Audit log",
    detail: "Append-only record of every action, actor and reason.",
    columns: [
      "occurred_at", "actor", "action", "entity_type", "entity_id", "reason",
      "previous_value", "new_value",
    ],
    query: (projectId) =>
      rows(sql`
        SELECT occurred_at, actor_label AS actor, action, entity_type, entity_id,
               reason, previous_value::text, new_value::text
        FROM audit_event
        WHERE project_id = ${projectId}::uuid
        ORDER BY occurred_at
      `),
  },
};

/** One report as CSV. */
export async function renderReport(
  access: ProjectAccess,
  key: ReportKey,
): Promise<{ filename: string; csv: string; rowCount: number }> {
  assertCanExport(access);

  const definition = REPORTS[key];
  const data = await definition.query(access.projectId);

  return {
    filename: `${key}.csv`,
    csv: toCsv(definition.columns, data),
    rowCount: data.length,
  };
}

export async function reportRowCounts(
  projectId: string,
): Promise<Record<ReportKey, number>> {
  const entries = await Promise.all(
    (Object.keys(REPORTS) as ReportKey[]).map(async (key) => {
      const data = await REPORTS[key].query(projectId);
      return [key, data.length] as const;
    }),
  );

  return Object.fromEntries(entries) as Record<ReportKey, number>;
}

/* -------------------------------------------------------------------------- */
/* Verification package — REQ-79                                              */
/* -------------------------------------------------------------------------- */

export type EvidenceCheck = {
  filename: string;
  storageKey: string;
  recordedChecksum: string;
  state: "verified" | "checksum_mismatch" | "missing";
  computedChecksum?: string;
};

export type PackageManifest = {
  generatedAt: string;
  generatedBy: string;
  project: { code: string; name: string; methodology: string; methodologyVersion: string };
  periods: { start: string; end: string; status: string }[];
  massBalance: Awaited<ReturnType<typeof projectMassBalance>>;
  readiness: { label: string; state: string; blocking: boolean; detail: string }[];
  reports: { file: string; title: string; rows: number; sha256: string }[];
  evidence: {
    total: number;
    verified: number;
    problems: EvidenceCheck[];
  };
  /** False when anything above could not be verified. Stated, never assumed. */
  complete: boolean;
};

export type VerificationPackage = {
  filename: string;
  archive: Buffer;
  manifest: PackageManifest;
};

function assertCanExport(access: ProjectAccess) {
  if (!roleHasPermission(access.role, "report.export")) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "report.export"`,
    );
  }
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Builds the package a verifier receives.
 *
 * Evidence bytes are pulled from storage and **re-hashed here**. Copying the checksum
 * out of the row would only prove the row is self-consistent; recomputing it proves the
 * file in the package is the file that was attested to. A mismatch or a missing object
 * is reported in the manifest and marks the package incomplete rather than being
 * dropped silently.
 */
export async function buildVerificationPackage(
  access: ProjectAccess,
): Promise<VerificationPackage> {
  assertCanExport(access);

  const [proj] = await db
    .select()
    .from(project)
    .where(eq(project.id, access.projectId))
    .limit(1);

  if (!proj) throw new Error("Unknown project");

  const [periods, balance, readiness, files] = await Promise.all([
    db
      .select({
        start: reportingPeriod.periodStart,
        end: reportingPeriod.periodEnd,
        status: reportingPeriod.status,
      })
      .from(reportingPeriod)
      .where(eq(reportingPeriod.projectId, access.projectId)),
    projectMassBalance(access.projectId),
    periodReadiness(access.projectId),
    db
      .select({
        filename: evidenceFile.filename,
        storageKey: evidenceFile.storageKey,
        checksum: evidenceFile.checksumSha256,
        documentType: evidenceFile.documentType,
      })
      .from(evidenceFile)
      .where(
        sql`${evidenceFile.projectId} = ${access.projectId}::uuid AND ${evidenceFile.status} = 'active'`,
      ),
  ]);

  const entries: TarEntry[] = [];
  const generatedAt = new Date();

  /* ---- Registers ---- */
  const reports: PackageManifest["reports"] = [];

  for (const key of Object.keys(REPORTS) as ReportKey[]) {
    const definition = REPORTS[key];
    const data = await definition.query(access.projectId);
    const csv = Buffer.from(toCsv(definition.columns, data), "utf8");
    const file = `data/${key}.csv`;

    entries.push({ name: file, content: csv, modified: generatedAt });
    reports.push({
      file,
      title: definition.title,
      rows: data.length,
      sha256: sha256(csv),
    });
  }

  /* ---- Evidence ---- */
  const storage = getStorage();
  const problems: EvidenceCheck[] = [];
  let verified = 0;
  const usedNames = new Set<string>();

  for (const file of files) {
    let bytes: Buffer | null = null;
    try {
      bytes = await storage.get(file.storageKey);
    } catch {
      bytes = null;
    }

    if (!bytes) {
      problems.push({
        filename: file.filename,
        storageKey: file.storageKey,
        recordedChecksum: file.checksum,
        state: "missing",
      });
      continue;
    }

    const computed = sha256(bytes);
    if (computed !== file.checksum) {
      problems.push({
        filename: file.filename,
        storageKey: file.storageKey,
        recordedChecksum: file.checksum,
        computedChecksum: computed,
        state: "checksum_mismatch",
      });
      continue;
    }

    /* Named by checksum prefix so two files with the same name cannot collide, and
       so the archive entry is traceable back to the evidence index. */
    let name = `evidence/${computed.slice(0, 12)}-${safeName(file.filename)}`;
    let suffix = 1;
    while (usedNames.has(name)) {
      name = `evidence/${computed.slice(0, 12)}-${suffix}-${safeName(file.filename)}`;
      suffix += 1;
    }
    usedNames.add(name);

    entries.push({ name, content: bytes, modified: generatedAt });
    verified += 1;
  }

  const manifest: PackageManifest = {
    generatedAt: generatedAt.toISOString(),
    generatedBy: access.user.name,
    project: {
      code: proj.projectCode,
      name: proj.projectName,
      methodology: proj.methodology,
      methodologyVersion: proj.methodologyVersion,
    },
    periods,
    massBalance: balance,
    readiness: readiness.checks.map((c) => ({
      label: c.label,
      state: c.state,
      blocking: c.blocking,
      detail: c.detail,
    })),
    reports,
    evidence: { total: files.length, verified, problems },
    complete: balance.reconciles && problems.length === 0,
  };

  entries.unshift({
    name: "manifest.json",
    content: JSON.stringify(manifest, null, 2),
    modified: generatedAt,
  });

  entries.push({
    name: "README.txt",
    content: readme(manifest),
    modified: generatedAt,
  });

  const stamp = generatedAt.toISOString().slice(0, 10);

  return {
    filename: `verification-package-${proj.projectCode}-${stamp}.tar.gz`,
    archive: createTarGz(entries),
    manifest,
  };
}

function safeName(filename: string): string {
  return filename.toLowerCase().replace(/[^a-z0-9.\-_]+/g, "-").slice(-80);
}

function readme(manifest: PackageManifest): string {
  const lines = [
    `Verification package — ${manifest.project.name} (${manifest.project.code})`,
    `Generated ${manifest.generatedAt} by ${manifest.generatedBy}`,
    `Methodology: ${manifest.project.methodology} ${manifest.project.methodologyVersion}`,
    "",
    "CONTENTS",
    "  manifest.json   Machine-readable index, checksums and completeness result.",
    "  data/*.csv      One extract per register. Every figure is derived from the",
    "                  movement ledger; none of it is stored separately.",
    "  evidence/*      Every active evidence file, named by the first 12 characters",
    "                  of its SHA-256 so it can be matched to data/evidence.csv.",
    "",
    "HOW TO CHECK THIS PACKAGE",
    "  1. Re-compute the SHA-256 of any file under evidence/ and compare it with the",
    "     checksum_sha256 column in data/evidence.csv. They must match.",
    "  2. Re-compute the balance of any container by summing data/movements.csv:",
    "     add quantity_kg where the container is the destination, subtract",
    "     quantity_kg + loss_kg where it is the source. The result must equal",
    "     balance_kg in data/containers.csv.",
    "  3. Check conservation: recovered must equal held + destroyed + other outflows",
    "     + losses, exactly. The figures are in manifest.json under massBalance.",
    "",
    "MASS BALANCE",
    `  Recovered        ${manifest.massBalance.recovered} kg`,
    `  Held             ${manifest.massBalance.held} kg`,
    `  Destroyed        ${manifest.massBalance.destroyed} kg`,
    `  Other outflows   ${manifest.massBalance.otherOutflows} kg`,
    `  Losses           ${manifest.massBalance.losses} kg`,
    `  Unaccounted      ${manifest.massBalance.unaccounted} kg`,
    "",
    `EVIDENCE   ${manifest.evidence.verified} of ${manifest.evidence.total} files verified`,
  ];

  if (manifest.evidence.problems.length > 0) {
    lines.push("", "PROBLEMS");
    for (const problem of manifest.evidence.problems) {
      lines.push(`  ${problem.state}: ${problem.filename} (${problem.storageKey})`);
    }
  }

  lines.push(
    "",
    manifest.complete
      ? "This package is COMPLETE: conservation holds and every evidence file verified."
      : "This package is INCOMPLETE. See PROBLEMS above and manifest.json for detail.",
    "",
  );

  return lines.join("\n");
}
