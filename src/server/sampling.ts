import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  container,
  evidenceFile,
  labAnalysis,
  labComponent,
  organisation,
  projectConfig,
  refrigerant,
  sample,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { abs, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { postMaterialEvent } from "./ledger";

/**
 * Sampling & laboratory — Phase 4, workflow W7.
 *
 *   created → collected → in_transit → at_lab → analysed → accepted
 *                                                    └──→ rejected
 *
 * An accepted analysis is what turns a container's composition from an *assumption*
 * into a *measurement*. Until then the lineage engine's apportionment is the best
 * available answer, and the UI says so. That is the whole point of this phase: it is
 * the only place in the product where a declared refrigerant can be contradicted by
 * evidence.
 */

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

export class SamplingError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "SamplingError";
  }
}

/* -------------------------------------------------------------------------- */
/* Sample custody                                                             */
/* -------------------------------------------------------------------------- */

export type CreateSampleInput = {
  projectId: string;
  sourceContainerId: string;
  /** Mass drawn off. Optional only because some methods take a vapour phase draw. */
  sampleQuantity?: string | number | null;
  sampledAt: Date;
  samplingMethod?: string | null;
  /** REQ-50 — ties the physical seal to the record. */
  sealReference: string;
  laboratoryOrganisationId?: string | null;
};

/**
 * Registering a sample **removes its mass from the container**.
 *
 * A 250 g draw physically leaves the cylinder. If the ledger did not record it, the
 * container balance would overstate by exactly the sample mass and the difference
 * would resurface later as an unexplained receipt shortfall. The withdrawal posts as
 * a line with a source and no destination, which `project_unaccounted_mass()` counts
 * as discharged — so conservation still holds.
 */
export async function createSample(access: ProjectAccess, input: CreateSampleInput) {
  assertCan(access, "sample.create", input.projectId);

  if (!input.sealReference?.trim()) {
    throw new SamplingError(
      "A seal reference is required — it is what ties the analysis to this physical material",
      "seal_required",
    );
  }

  const [source] = await db
    .select({
      code: container.containerCode,
      projectId: container.projectId,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(eq(container.id, input.sourceContainerId))
    .limit(1);

  if (!source) throw new SamplingError("Unknown container", "unknown_container");
  if (source.projectId !== input.projectId) {
    throw new SamplingError(
      `Container ${source.code} belongs to a different project`,
      "container_wrong_project",
    );
  }

  const quantity = parseDecimal(input.sampleQuantity ?? 0);
  if (quantity < 0n) {
    throw new SamplingError("Sample quantity cannot be negative", "negative_quantity");
  }

  const balance = parseDecimal(source.balance);
  if (balance <= 0n) {
    throw new SamplingError(
      `Container ${source.code} is empty — there is nothing to sample`,
      "container_empty",
    );
  }
  if (quantity > balance) {
    throw new SamplingError(
      `Container ${source.code} holds ${formatDecimal(balance)} kg; a ${formatDecimal(quantity)} kg sample cannot be drawn from it`,
      "sample_exceeds_balance",
    );
  }

  /* Posted before the sample row so a failed withdrawal never leaves a sample record
     claiming mass that is still counted in the container. */
  let eventId: string | undefined;
  if (quantity > 0n) {
    const event = await postMaterialEvent({
      access,
      eventType: "sample_withdrawal",
      occurredAt: input.sampledAt,
      notes: `Sample drawn from ${source.code}, seal ${input.sealReference}`,
      lines: [
        {
          sourceContainerId: input.sourceContainerId,
          destinationContainerId: null,
          quantity: formatDecimal(quantity),
          lossQuantity: "0",
          lossReason: null,
        },
      ],
    });
    eventId = event.id;
  }

  return db.transaction(async (tx) => {
    const [{ reference }] = (
      await tx.execute(sql`SELECT next_reference(${input.projectId}::uuid, 'S') AS reference`)
    ).rows as unknown as { reference: string }[];

    const [row] = await tx
      .insert(sample)
      .values({
        sampleReference: reference,
        projectId: input.projectId,
        sourceContainerId: input.sourceContainerId,
        sampleQuantity: quantity > 0n ? formatDecimal(quantity) : null,
        sampledAt: input.sampledAt,
        sampledBy: access.user.id,
        sampledByName: access.user.name,
        laboratoryOrganisationId: input.laboratoryOrganisationId ?? null,
        samplingMethod: input.samplingMethod ?? null,
        sealReference: input.sealReference.trim(),
        status: "created",
        createdBy: access.user.id,
      })
      .returning();

    await recordAudit(tx, {
      projectId: input.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "sample.create",
      entityType: "sample",
      entityId: row.id,
      newValue: {
        reference,
        container: source.code,
        seal: row.sealReference,
        withdrawal: eventId ?? null,
      },
    });

    return row;
  });
}

/**
 * Custody transitions. Each is a single step forward — the chain of custody is the
 * evidence, so skipping "in_transit" to mark a sample at the lab would erase the fact
 * that it was ever in someone's hands.
 */
const CUSTODY_ORDER = ["created", "collected", "in_transit", "at_lab"] as const;

export type CustodyState = (typeof CUSTODY_ORDER)[number];

export async function advanceSample(
  access: ProjectAccess,
  sampleId: string,
  to: CustodyState,
  note?: string,
) {
  const record = await loadSample(sampleId);
  assertCan(access, "sample.create", record.projectId);

  const from = CUSTODY_ORDER.indexOf(record.status as CustodyState);
  const next = CUSTODY_ORDER.indexOf(to);

  if (from < 0) {
    throw new SamplingError(
      `${record.sampleReference} is ${record.status} — its custody chain is already complete`,
      "custody_closed",
    );
  }
  if (next !== from + 1) {
    throw new SamplingError(
      `${record.sampleReference} cannot go from "${record.status}" to "${to}"`,
      "invalid_transition",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(sample)
      .set({ status: to })
      .where(eq(sample.id, sampleId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: `sample.${to}`,
      entityType: "sample",
      entityId: sampleId,
      previousValue: { status: record.status },
      newValue: { status: to },
      reason: note ?? null,
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Analysis                                                                   */
/* -------------------------------------------------------------------------- */

export type AnalysisComponentInput = {
  /** Free text, because a lab reports species it may not have a master row for. */
  speciesCode: string;
  concentrationPercent: string | number;
  refrigerantId?: string | null;
};

export type SubmitAnalysisInput = {
  sampleId: string;
  laboratoryOrganisationId?: string | null;
  laboratoryReportNumber?: string | null;
  analysisDate?: string | null;
  analysisMethod?: string | null;
  accreditationStatus?: string | null;
  components: AnalysisComponentInput[];
  moistureResultPpm?: string | number | null;
  residueResultPercent?: string | number | null;
  deviations?: string | null;
  reportFileId?: string | null;
};

const ONE_HUNDRED = parseDecimal(100);

/**
 * Lab result entry — REQ-52 to REQ-58.
 *
 * Effective GWP and eligible mass are **recomputed here** from the component rows and
 * the refrigerant master. They are never read from the caller: REQ-54 exists because a
 * single mistyped GWP silently changes how many credits a destruction batch is worth,
 * and no reviewer would catch it by reading the number back.
 */
export async function submitAnalysis(access: ProjectAccess, input: SubmitAnalysisInput) {
  const record = await loadSample(input.sampleId);
  assertCan(access, "analysis.submit", record.projectId);

  /* Accepted is terminal. Saying so plainly matters more than it looks: the generic
     "not at the laboratory" message below would send a lab hunting for a custody
     problem when the real answer is that the composition is already settled. */
  if (record.status === "accepted") {
    throw new SamplingError(
      `${record.sampleReference} already has an accepted analysis. A further result requires that acceptance to be withdrawn first.`,
      "already_accepted",
    );
  }
  if (record.status !== "at_lab" && record.status !== "analysed") {
    throw new SamplingError(
      `${record.sampleReference} is "${record.status}" — a result can only be entered once it has reached the laboratory`,
      "sample_not_at_lab",
    );
  }
  if (input.components.length === 0) {
    throw new SamplingError(
      "An analysis must record at least one species",
      "no_components",
    );
  }

  const concentrations = input.components.map((c) => parseDecimal(c.concentrationPercent));
  if (concentrations.some((c) => c < 0n)) {
    throw new SamplingError("A concentration cannot be negative", "negative_concentration");
  }

  const total = concentrations.reduce((sum, c) => sum + c, 0n);

  const [config] = await db
    .select({ tolerance: projectConfig.toleranceCompositionPercent })
    .from(projectConfig)
    .where(eq(projectConfig.projectId, record.projectId))
    .limit(1);

  const tolerance = parseDecimal(config?.tolerance ?? "2.000");

  /* REQ-53. A composition that does not add up means either a species is missing or a
     figure was mistyped, and either way the derived GWP below would be wrong. */
  if (abs(total - ONE_HUNDRED) > tolerance) {
    throw new SamplingError(
      `Components total ${formatDecimal(total)}% — outside the ${formatDecimal(tolerance)}% tolerance around 100%. ` +
        `Check for a missing species or a transposed figure.`,
      "composition_not_100",
    );
  }

  const { effectiveGwp, eligiblePercent, resolved } = await deriveFromComponents(
    input.components,
    concentrations,
  );

  return db.transaction(async (tx) => {
    /* REQ-58 — a revision never edits the previous result. The old row is marked
       superseded and stays readable, which is what a verifier re-running an old
       report needs. */
    const [previous] = await tx
      .select()
      .from(labAnalysis)
      .where(eq(labAnalysis.sampleId, input.sampleId))
      .orderBy(desc(labAnalysis.version))
      .limit(1);

    if (previous) {
      await tx
        .update(labAnalysis)
        .set({ resultStatus: "superseded" })
        .where(eq(labAnalysis.id, previous.id));
    }

    const [row] = await tx
      .insert(labAnalysis)
      .values({
        sampleId: input.sampleId,
        laboratoryOrganisationId:
          input.laboratoryOrganisationId ?? record.laboratoryOrganisationId ?? null,
        laboratoryReportNumber: input.laboratoryReportNumber ?? null,
        analysisDate: input.analysisDate ?? null,
        analysisMethod: input.analysisMethod ?? null,
        accreditationStatus: input.accreditationStatus ?? null,
        effectiveGwp: formatDecimal(effectiveGwp),
        moistureResultPpm:
          input.moistureResultPpm != null
            ? formatDecimal(parseDecimal(input.moistureResultPpm))
            : null,
        residueResultPercent:
          input.residueResultPercent != null
            ? formatDecimal(parseDecimal(input.residueResultPercent))
            : null,
        eligibleMassPercent: formatDecimal(eligiblePercent),
        resultStatus: "submitted",
        deviations: input.deviations ?? null,
        reportFileId: input.reportFileId ?? null,
        version: (previous?.version ?? 0) + 1,
        supersedesId: previous?.id ?? null,
        createdBy: access.user.id,
      })
      .returning();

    await tx.insert(labComponent).values(
      input.components.map((component, index) => ({
        labAnalysisId: row.id,
        refrigerantId: resolved[index] ?? null,
        speciesCode: component.speciesCode,
        concentrationPercent: formatDecimal(concentrations[index]),
      })),
    );

    await tx.update(sample).set({ status: "analysed" }).where(eq(sample.id, input.sampleId));

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "analysis.submit",
      entityType: "lab_analysis",
      entityId: row.id,
      previousValue: previous ? { version: previous.version } : null,
      newValue: {
        sample: record.sampleReference,
        version: row.version,
        effectiveGwp: formatDecimal(effectiveGwp),
        eligibleMassPercent: formatDecimal(eligiblePercent),
      },
    });

    return row;
  });
}

/**
 * Derives the two numbers that matter, from the component rows and the refrigerant
 * master.
 *
 * A species the master does not know contributes its mass to the total but neither GWP
 * nor eligibility — an unidentified fraction is not creditable, and assuming otherwise
 * would inflate the batch.
 */
async function deriveFromComponents(
  components: AnalysisComponentInput[],
  concentrations: Decimal[],
): Promise<{ effectiveGwp: Decimal; eligiblePercent: Decimal; resolved: (string | null)[] }> {
  const codes = components.map((c) => c.speciesCode.trim());

  const master = await db
    .select({
      id: refrigerant.id,
      code: refrigerant.refrigerantCode,
      gwp: refrigerant.gwp,
      eligible: refrigerant.eligible,
    })
    .from(refrigerant);

  const byId = new Map(master.map((m) => [m.id, m]));
  const byCode = new Map(master.map((m) => [m.code, m]));

  let weightedGwp = 0n;
  let eligiblePercent = 0n;
  const resolved: (string | null)[] = [];

  for (let i = 0; i < components.length; i += 1) {
    const explicit = components[i].refrigerantId
      ? byId.get(components[i].refrigerantId!)
      : undefined;
    const match = explicit ?? byCode.get(codes[i]);

    resolved.push(match?.id ?? null);
    if (!match) continue;

    /* concentration (scale 3) × gwp (scale 3 after parse) is scale 6; dividing by
       100 × 1000 brings it back to scale 3 without ever touching a float. */
    weightedGwp += (concentrations[i] * parseDecimal(match.gwp)) / 100000n;

    if (match.eligible) eligiblePercent += concentrations[i];
  }

  /* REQ-55 — the fraction is a percentage, so a composition that over-totals inside
     tolerance must not produce an eligible mass above 100%. */
  if (eligiblePercent > ONE_HUNDRED) eligiblePercent = ONE_HUNDRED;

  return { effectiveGwp: weightedGwp, eligiblePercent, resolved };
}

/**
 * QA acceptance — the moment the measurement supersedes the apportioned estimate.
 *
 * REQ-57 makes the laboratory report mandatory here rather than at submission: a lab
 * may enter provisional figures, but nothing becomes the project's answer without the
 * document behind it.
 */
export async function acceptAnalysis(
  access: ProjectAccess,
  analysisId: string,
  note?: string,
) {
  const { analysis, record } = await loadAnalysis(analysisId);
  assertCan(access, "analysis.accept", record.projectId);

  if (analysis.resultStatus !== "submitted") {
    throw new SamplingError(
      `An analysis in state "${analysis.resultStatus}" cannot be accepted`,
      "invalid_transition",
    );
  }

  await assertReportAttached(record.projectId, analysis.id, analysis.reportFileId);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(labAnalysis)
      .set({
        resultStatus: "accepted",
        acceptedAt: new Date(),
        acceptedBy: access.user.id,
      })
      .where(eq(labAnalysis.id, analysisId))
      .returning();

    await tx.update(sample).set({ status: "accepted" }).where(eq(sample.id, record.id));

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "analysis.accept",
      entityType: "lab_analysis",
      entityId: analysisId,
      previousValue: { status: analysis.resultStatus },
      newValue: {
        status: "accepted",
        sample: record.sampleReference,
        effectiveGwp: row.effectiveGwp,
      },
      reason: note ?? null,
    });

    return row;
  });
}

export async function rejectAnalysis(
  access: ProjectAccess,
  analysisId: string,
  reason: string,
) {
  if (!reason || reason.trim().length < 10) {
    throw new SamplingError(
      "Rejecting an analysis requires a substantive reason — the laboratory has to act on it",
      "reason_required",
    );
  }

  const { analysis, record } = await loadAnalysis(analysisId);
  assertCan(access, "analysis.accept", record.projectId);

  if (analysis.resultStatus !== "submitted") {
    throw new SamplingError(
      `An analysis in state "${analysis.resultStatus}" cannot be rejected`,
      "invalid_transition",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(labAnalysis)
      .set({ resultStatus: "rejected" })
      .where(eq(labAnalysis.id, analysisId))
      .returning();

    /* Back to `at_lab`, not `rejected`: the sample is still physically at the
       laboratory and a corrected result is expected from it. */
    await tx.update(sample).set({ status: "at_lab" }).where(eq(sample.id, record.id));

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "analysis.reject",
      entityType: "lab_analysis",
      entityId: analysisId,
      previousValue: { status: analysis.resultStatus },
      newValue: { status: "rejected", sample: record.sampleReference },
      reason,
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */

async function loadSample(id: string) {
  const [row] = await db.select().from(sample).where(eq(sample.id, id)).limit(1);
  if (!row) throw new SamplingError("Unknown sample", "not_found");
  return row;
}

async function loadAnalysis(id: string) {
  const [row] = await db
    .select({ analysis: labAnalysis, record: sample })
    .from(labAnalysis)
    .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
    .where(eq(labAnalysis.id, id))
    .limit(1);

  if (!row) throw new SamplingError("Unknown analysis", "not_found");
  return row;
}

async function assertReportAttached(
  projectId: string,
  analysisId: string,
  reportFileId: string | null,
) {
  if (reportFileId) return;

  const [attached] = await db
    .select({ id: evidenceFile.id })
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.projectId, projectId),
        eq(evidenceFile.entityType, "lab_analysis"),
        eq(evidenceFile.entityId, analysisId),
        eq(evidenceFile.status, "active"),
      ),
    )
    .limit(1);

  if (!attached) {
    throw new SamplingError(
      "The laboratory report must be attached before the result can be accepted",
      "report_required",
    );
  }
}

/** Laboratories available to a project, for the sampling form. */
export async function listLaboratories() {
  return db
    .select({
      id: organisation.id,
      name: sql<string>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`,
      accreditation: organisation.registrationNumber,
    })
    .from(organisation)
    .where(
      and(eq(organisation.organisationType, "laboratory"), eq(organisation.status, "active")),
    );
}
