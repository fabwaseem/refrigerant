import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  attestation,
  collectionPoint,
  container,
  destructionFacility,
  equipment,
  evidenceFile,
  organisation,
  project,
  projectConfig,
  refrigerant,
  reportingPeriod,
  technician,
  user as userTable,
} from "../schema";
import type { ProjectAccess } from "@/lib/auth/session";
import type { PutObjectInput, StorageDriver } from "@/lib/storage";
import { __setStorageForTests } from "@/lib/storage";
import {
  PERMISSIONS,
  WRITE_PERMISSIONS,
  type Permission,
  permissionsForRole,
  roleHasPermission,
  type ProjectRole,
} from "@/lib/auth/permissions";
import { acceptRecovery, createRecovery, submitRecovery } from "@/server/recovery";
import { postSplit, postTransfer } from "@/server/movements";
import { acceptAnalysis, advanceSample, createSample, submitAnalysis } from "@/server/sampling";
import { createShipment, dispatchShipment, receiveShipment } from "@/server/shipment";
import {
  approveDestruction,
  createDestruction,
  lockDestruction,
  recordDestroyed,
} from "@/server/destruction";
import { lockPeriod } from "@/server/period";
import { resolveException } from "@/server/exceptions";
import { projectMassBalance, periodReadiness } from "@/server/mass-balance";
import { buildVerificationPackage } from "@/server/reports";
import { custodyChain } from "@/server/queries/custody";

/**
 * Phase 8 — hardening.
 *
 * Plan §24.2 asks for integration coverage across the phase boundaries, §24.3 for the
 * end-to-end scenarios A–E, and §23 for permission testing. Every earlier suite proves
 * its own phase; this one proves they connect, which is where a system built in phases
 * actually breaks.
 *
 * Run with:  pnpm test:phase8
 */

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  ✗ ${name}`);
    console.log(`      ${(error as Error).message.split("\n")[0]}`);
  }
}

function section(title: string) {
  console.log(`\n${title}\n`);
}

class MemoryStorage implements StorageDriver {
  readonly name = "memory";
  readonly objects = new Map<string, Buffer>();
  async put({ key, body }: PutObjectInput) {
    this.objects.set(key, body);
    return {
      key,
      size: body.length,
      checksumSha256: createHash("sha256").update(body).digest("hex"),
    };
  }
  async get(key: string) {
    const value = this.objects.get(key);
    if (!value) throw new Error(`No such object: ${key}`);
    return value;
  }
  async exists(key: string) {
    return this.objects.has(key);
  }
  async signedUrl(key: string) {
    return `memory://${key}`;
  }
  async deleteObject(key: string) {
    this.objects.delete(key);
  }
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 8 — hardening & integration\n" + "=".repeat(48));

  const storage = new MemoryStorage();
  __setStorageForTests(storage);

  const suffix = randomUUID().slice(0, 8);

  /* ================= Permissions (§23 permission testing) ================= */
  section("Permission matrix");

  const ROLES: ProjectRole[] = [
    "admin",
    "project_manager",
    "technician",
    "facility_operator",
    "laboratory",
    "destruction_facility",
    "verifier",
  ];

  await test("every role's permissions are drawn from the declared vocabulary", () => {
    for (const role of ROLES) {
      for (const permission of permissionsForRole(role)) {
        assert.ok(
          (PERMISSIONS as readonly string[]).includes(permission),
          `${role} holds "${permission}", which is not a declared permission`,
        );
      }
    }
  });

  await test("the verifier holds no write permission at all", () => {
    const writes = permissionsForRole("verifier").filter((p) =>
      WRITE_PERMISSIONS.includes(p),
    );
    assert.deepEqual(writes, [], "a verifier that can write has stopped being a verifier");
  });

  await test("no role can both perform and approve the same step", () => {
    /* The separations that matter: whoever does the work must not sign it off. */
    const conflicts: [Permission, Permission][] = [
      ["recovery.create", "recovery.review"],
      ["analysis.submit", "analysis.accept"],
      ["destruction.create", "destruction.approve"],
    ];

    for (const role of ROLES) {
      if (role === "admin" || role === "project_manager") continue; // see below
      for (const [performs, approves] of conflicts) {
        assert.ok(
          !(roleHasPermission(role, performs) && roleHasPermission(role, approves)),
          `${role} can both ${performs} and ${approves}`,
        );
      }
    }
  });

  await test("the roles that do hold both sides are only admin and project manager", () => {
    /* Documented rather than hidden: on a small project one person supervises, and
       the audit trail is what makes that acceptable. The test exists so widening it
       to a fourth role is a deliberate act. */
    const both = ROLES.filter(
      (role) =>
        roleHasPermission(role, "destruction.create") &&
        roleHasPermission(role, "destruction.approve"),
    );
    assert.deepEqual(both.sort(), ["admin", "project_manager"]);
  });

  await test("a technician cannot touch inventory", () => {
    for (const permission of [
      "movement.create",
      "container.weigh",
      "shipment.create",
      "destruction.create",
      "period.lock",
    ] as const) {
      assert.equal(
        roleHasPermission("technician", permission),
        false,
        `a technician must not hold ${permission}`,
      );
    }
  });

  /* ================= Fixture for the end-to-end run ================= */
  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P8 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [destOrg] = await db
    .insert(organisation)
    .values({
      legalName: `P8 Destruction ${suffix}`,
      organisationType: "destruction_facility",
      country: "AE",
    })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Project Manager",
      email: `p8-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P8-${suffix}`,
      projectName: "Phase 8 test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  await db.insert(projectConfig).values({ projectId: proj.id });

  const [period] = await db
    .insert(reportingPeriod)
    .values({
      projectId: proj.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      status: "open",
    })
    .returning();

  const pm: ProjectAccess = {
    user: {
      id: opUser.id,
      name: opUser.name,
      email: opUser.email,
      organisationId: org.id,
      status: "active",
    },
    projectId: proj.id,
    role: "project_manager",
  };
  const op: ProjectAccess = { ...pm, role: "facility_operator" };
  const labAccess: ProjectAccess = { ...pm, role: "laboratory" };
  const destAccess: ProjectAccess = { ...pm, role: "destruction_facility" };

  const [facility] = await db
    .insert(destructionFacility)
    .values({
      organisationId: destOrg.id,
      facilityName: `Kiln ${suffix}`,
      country: "AE",
      permitReference: `PERMIT-${suffix}`,
      permitExpiry: "2030-01-01",
      destructionTechnology: "Rotary kiln",
      dre: "99.9990",
      status: "active",
    })
    .returning();

  const [gas] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R134a-${suffix}`,
      refrigerantName: "Gas",
      category: "hfc",
      gwp: "1430.00",
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "P8 site", siteReference: `S8-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ8-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "500.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P8 Technician",
      technicianReference: `T8-${suffix}`,
      licenceExpiry: "2030-01-01",
      status: "active",
    })
    .returning();

  let containerSeq = 0;
  const mkContainer = async (capacity = 500) => {
    containerSeq += 1;
    const [c] = await db
      .insert(container)
      .values({
        projectId: proj.id,
        containerCode: `P8-${suffix}-${containerSeq}`,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: capacity > 100 ? "aggregation_tank" : "recovery_cylinder",
        tareWeight: "12.000",
        maximumCapacity: capacity.toFixed(3),
      })
      .returning();
    return c;
  };

  const attach = async (entityType: string, entityId: string, documentType: "equipment_photo" | "nameplate_photo" | "lab_report" | "destruction_certificate" | "transport_document") => {
    const written = await storage.put({
      key: `p8/${randomUUID()}`,
      body: Buffer.from(`${documentType} for ${entityId}`, "utf8"),
      contentType: "text/plain",
    });
    await db.insert(evidenceFile).values({
      projectId: proj.id,
      entityType,
      entityId,
      documentType,
      filename: `${documentType}.txt`,
      storageKey: written.key,
      mimeType: "text/plain",
      fileSize: written.size,
      checksumSha256: written.checksumSha256,
      uploadedByName: "Operator",
      status: "active",
    });
  };

  const balanceOf = async (id: string) => {
    const rows = await db.execute(sql`SELECT container_balance(${id}::uuid) AS b`);
    return Number((rows.rows[0] as { b: string }).b);
  };

  /** The full Phase 2 path: create → evidence → attest → submit → accept. */
  const recoverInto = async (containerId: string, quantity: string, at: string) => {
    const record = await createRecovery(pm, {
      projectId: proj.id,
      equipmentId: asset.id,
      collectionPointId: site.id,
      technicianId: tech.id,
      refrigerantId: gas.id,
      quantityRecovered: quantity,
      destinationContainerId: containerId,
      activity: "decommissioning",
      reuseConfirmation: true,
      recoveryCompletedAt: new Date(at),
    });

    await attach("recovery_event", record.id, "equipment_photo");
    await attach("recovery_event", record.id, "nameplate_photo");
    await db.insert(attestation).values({
      recoveryEventId: record.id,
      attestationType: "technician_declaration",
      attestationVersion: "1.0",
      declarationTextVersion: "1.0",
      signedByName: tech.fullName,
      signedAt: new Date(at),
    });

    await submitRecovery(pm, record.id);
    return acceptRecovery(pm, record.id, "Evidence complete");
  };

  /* ================= §24.2 integration across phase boundaries ================= */
  section("§24.2 · Integration across the phase boundaries");

  const c1 = await mkContainer(50);
  const c2 = await mkContainer(500);
  const t1 = await mkContainer(500);

  await test("recovery → inventory", async () => {
    await recoverInto(c1.id, "40.000", "2026-02-01T09:00:00Z");
    await recoverInto(c2.id, "60.000", "2026-02-02T09:00:00Z");

    assert.equal(await balanceOf(c1.id), 40);
    assert.equal(await balanceOf(c2.id), 60);
  });

  await test("inventory → transfer", async () => {
    await postTransfer({
      access: op,
      projectId: proj.id,
      occurredAt: new Date("2026-03-01T09:00:00Z"),
      sources: [
        { containerId: c1.id, quantity: "40.000" },
        { containerId: c2.id, quantity: "60.000" },
      ],
      destinationContainerId: t1.id,
      receivedQuantity: "100.000",
    });

    assert.equal(await balanceOf(t1.id), 100);
    assert.equal(await balanceOf(c1.id), 0);
  });

  let analysisId = "";

  await test("transfer → sample → accepted analysis", async () => {
    const sample = await createSample(op, {
      projectId: proj.id,
      sourceContainerId: t1.id,
      sampleQuantity: "0.250",
      sampledAt: new Date("2026-03-10T09:00:00Z"),
      sealReference: `SEAL-${suffix}`,
    });
    await advanceSample(op, sample.id, "collected");
    await advanceSample(op, sample.id, "in_transit");
    await advanceSample(op, sample.id, "at_lab");

    const analysis = await submitAnalysis(labAccess, {
      sampleId: sample.id,
      components: [{ speciesCode: gas.refrigerantCode, concentrationPercent: "100.000" }],
    });
    await attach("lab_analysis", analysis.id, "lab_report");
    await acceptAnalysis(pm, analysis.id);

    analysisId = analysis.id;
    assert.equal(Number(analysis.effectiveGwp), 1430);
    assert.equal(
      await balanceOf(t1.id),
      99.75,
      "the sample draw must have left the container",
    );
  });

  let shipmentId = "";

  await test("sample → shipment", async () => {
    const shipment = await createShipment(op, {
      projectId: proj.id,
      destinationFacilityId: facility.id,
      containerIds: [t1.id],
      transportDocumentReference: `TD-${suffix}`,
    });
    await attach("shipment", shipment.id, "transport_document");

    await dispatchShipment(op, shipment.id, {
      dispatchDate: new Date("2026-03-20T08:00:00Z"),
    });
    await receiveShipment(destAccess, shipment.id, {
      receiptDate: new Date("2026-03-21T08:00:00Z"),
      lines: [{ containerId: t1.id, receivedNetWeight: "99.750" }],
    });

    shipmentId = shipment.id;
    assert.equal(await balanceOf(t1.id), 99.75, "a clean journey moves no mass");
  });

  let batchId = "";

  await test("shipment → destruction → approved and locked", async () => {
    const batch = await createDestruction(pm, {
      projectId: proj.id,
      destructionFacilityId: facility.id,
      shipmentId,
      labAnalysisId: analysisId,
      destructionDate: new Date("2026-04-01T09:00:00Z"),
      batchReference: `BATCH-${suffix}`,
      containerIds: [t1.id],
    });

    await recordDestroyed(pm, batch.id, {
      destroyedQuantity: batch.eligibleQuantity,
      certificateReference: `CERT-${suffix}`,
    });
    await attach("destruction_event", batch.id, "destruction_certificate");
    await approveDestruction(pm, batch.id);
    const locked = await lockDestruction(pm, batch.id);

    batchId = batch.id;
    assert.equal(locked.status, "locked");
    assert.equal(Number(locked.destroyedQuantity), 99.75);
    assert.equal(await balanceOf(t1.id), 0);
  });

  await test("destruction → reporting", async () => {
    /* References are generated, so the chain is found by looking it up. */
    const rows = await db.execute(
      sql`SELECT destruction_reference AS "reference" FROM destruction_event WHERE id = ${batchId}::uuid`,
    );
    const reference = (rows.rows[0] as { reference: string }).reference;
    const chain = await custodyChain(proj.id, reference);

    assert.ok(chain, "the batch must be traceable");
    assert.equal(chain.totalRecoveries, 2, "both recoveries must appear in the chain");
    assert.ok(chain.complete, "the chain must account for the whole batch");
  });

  /* ================= §24.3 scenarios ================= */
  section("§24.3 · End-to-end scenarios");

  await test("Scenario A · recovery → cylinder → destruction", async () => {
    const cylinder = await mkContainer(50);
    await recoverInto(cylinder.id, "12.000", "2026-05-01T09:00:00Z");

    const batch = await createDestruction(pm, {
      projectId: proj.id,
      destructionFacilityId: facility.id,
      labAnalysisId: analysisId,
      destructionDate: new Date("2026-05-05T09:00:00Z"),
      containerIds: [cylinder.id],
    });

    assert.equal(Number(batch.feedQuantity), 12);
    assert.equal(await balanceOf(cylinder.id), 0);

    const chain = await custodyChain(proj.id, batch.destructionReference);
    assert.equal(chain?.totalRecoveries, 1);
    assert.ok(chain?.complete);
  });

  await test("Scenario D · split, then two separate destructions", async () => {
    const source = await mkContainer(500);
    const a = await mkContainer(50);
    const b = await mkContainer(50);

    await recoverInto(source.id, "30.000", "2026-06-01T09:00:00Z");

    await postSplit({
      access: op,
      projectId: proj.id,
      occurredAt: new Date("2026-06-02T09:00:00Z"),
      sourceContainerId: source.id,
      destinations: [
        { containerId: a.id, quantity: "18.000" },
        { containerId: b.id, quantity: "12.000" },
      ],
    });

    assert.equal(await balanceOf(source.id), 0);
    assert.equal(await balanceOf(a.id), 18);
    assert.equal(await balanceOf(b.id), 12);

    const first = await createDestruction(pm, {
      projectId: proj.id,
      destructionFacilityId: facility.id,
      labAnalysisId: analysisId,
      destructionDate: new Date("2026-06-10T09:00:00Z"),
      containerIds: [a.id],
    });
    const second = await createDestruction(pm, {
      projectId: proj.id,
      destructionFacilityId: facility.id,
      labAnalysisId: analysisId,
      destructionDate: new Date("2026-06-11T09:00:00Z"),
      containerIds: [b.id],
    });

    /* Both halves must trace back to the same single recovery. */
    const firstChain = await custodyChain(proj.id, first.destructionReference);
    const secondChain = await custodyChain(proj.id, second.destructionReference);

    assert.equal(firstChain?.totalRecoveries, 1);
    assert.equal(secondChain?.totalRecoveries, 1);
    assert.equal(
      firstChain?.containers[0].recoveries[0].reference,
      secondChain?.containers[0].recoveries[0].reference,
      "a split does not create two origins",
    );
    assert.equal(Number(firstChain?.attributed), 18);
    assert.equal(Number(secondChain?.attributed), 12);
  });

  let blockingException = "";

  await test("Scenario E · a deliberate loss beyond tolerance blocks the period", async () => {
    const from = await mkContainer(50);
    const to = await mkContainer(500);
    await recoverInto(from.id, "20.000", "2026-07-01T09:00:00Z");

    const result = await postTransfer({
      access: op,
      projectId: proj.id,
      occurredAt: new Date("2026-07-02T09:00:00Z"),
      sources: [{ containerId: from.id, quantity: "20.000" }],
      destinationContainerId: to.id,
      receivedQuantity: "18.800", // 1.2 kg — material, above 2× the 0.3 kg tolerance
      resolution: "raise_exception",
    });

    assert.equal(result.severity, "material");
    assert.ok(result.exceptionReference);
    blockingException = result.exceptionReference!;

    const readiness = await periodReadiness(proj.id);
    const check = readiness.checks.find((c) => c.label === "Material discrepancies");
    assert.equal(check?.state, "fail");

    let refused = false;
    try {
      await lockPeriod(pm, period.id);
    } catch (error) {
      refused = true;
      assert.match((error as Error).message, /cannot be locked while/i);
    }
    assert.ok(refused, "REQ-78: the lock must be refused");
  });

  await test("resolving the discrepancy clears the block", async () => {
    const rows = await db.execute(
      sql`SELECT id FROM exception WHERE exception_reference = ${blockingException}
          AND project_id = ${proj.id}::uuid`,
    );
    const id = (rows.rows[0] as { id: string }).id;

    await resolveException(pm, id, {
      resolutionType: "approved_loss",
      note: "Re-weighed on a calibrated scale; accepted as a handling loss.",
    });

    const readiness = await periodReadiness(proj.id);
    const check = readiness.checks.find((c) => c.label === "Material discrepancies");
    assert.equal(check?.state, "pass");
  });

  /* ================= Whole-system invariants ================= */
  section("Whole-system invariants");

  await test("conservation holds after every scenario above", async () => {
    const statement = await projectMassBalance(proj.id);
    assert.equal(
      statement.unaccounted,
      "0.000",
      `unaccounted after the full run: ${statement.unaccounted} kg`,
    );
  });

  await test("the application statement and the SQL function agree", async () => {
    const statement = await projectMassBalance(proj.id);
    const rows = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(
      Number((rows.rows[0] as { unaccounted: string }).unaccounted),
      Number(statement.unaccounted),
    );
  });

  await test("every container's balance is reproducible from its own ledger", async () => {
    const rows = await db.execute(sql`
      SELECT c.container_code AS "code",
             container_balance(c.id) AS "derived",
             COALESCE((
               SELECT SUM(
                 CASE WHEN m.destination_container_id = c.id THEN m.quantity ELSE 0 END
               - CASE WHEN m.source_container_id = c.id THEN m.quantity + m.loss_quantity ELSE 0 END)
               FROM material_movement m
               JOIN material_event e ON e.id = m.event_id
               WHERE e.status = 'posted' AND e.voided_at IS NULL
                 AND (m.source_container_id = c.id OR m.destination_container_id = c.id)
             ), 0) AS "recomputed"
      FROM container c WHERE c.project_id = ${proj.id}::uuid
    `);

    for (const row of rows.rows as unknown as {
      code: string;
      derived: string;
      recomputed: string;
    }[]) {
      assert.equal(
        Number(row.derived),
        Number(row.recomputed),
        `${row.code}: container_balance disagrees with a fresh recomputation`,
      );
    }
  });

  await test("the verification package is complete for a clean project", async () => {
    const built = await buildVerificationPackage(pm);
    assert.ok(built.manifest.massBalance.reconciles);
    assert.equal(built.manifest.evidence.problems.length, 0);
    assert.ok(built.manifest.complete);
    assert.ok(built.archive.length > 0);
  });

  /* ================= Phase 8 exit criterion ================= */
  section("Phase 8 exit criterion");

  await test("nothing in the chain requires a spreadsheet to reconcile", async () => {
    /*
     * The exit criterion is that a pilot team needs no spreadsheet for core
     * chain-of-custody arithmetic. Concretely: every number a spreadsheet would be
     * used to compute is already derived and queryable.
     */
    const statement = await projectMassBalance(proj.id);
    const readiness = await periodReadiness(proj.id);

    assert.ok(statement.reconciles, "conservation is computed, not reconciled by hand");
    assert.ok(readiness.checks.length >= 7, "readiness is computed, not judged by hand");

    const chains = await db.execute(
      sql`SELECT destruction_reference AS "reference" FROM destruction_event WHERE project_id = ${proj.id}::uuid`,
    );

    for (const row of chains.rows as unknown as { reference: string }[]) {
      const chain = await custodyChain(proj.id, row.reference);
      assert.ok(chain, `${row.reference} has no traceable chain`);
      assert.ok(
        chain.complete,
        `${row.reference} does not fully trace — a reviewer would reach for a spreadsheet`,
      );
    }
  });

  /* ---------------- cleanup ---------------- */
  __setStorageForTests(undefined);
  await db.execute(sql`SET session_replication_role = replica`);

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM shipment_line WHERE shipment_id IN (SELECT id FROM shipment WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM shipment WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_facility WHERE id = ${facility.id}::uuid`);
  await db.execute(sql`DELETE FROM lab_component WHERE lab_analysis_id IN (SELECT la.id FROM lab_analysis la JOIN sample s ON s.id = la.sample_id WHERE s.project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM lab_analysis WHERE sample_id IN (SELECT id FROM sample WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM sample WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM attestation WHERE recovery_event_id IN (SELECT id FROM recovery_event WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM material_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM exception WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM recovery_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM container WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM equipment WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM collection_point WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM reference_sequence WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM project_config WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM project WHERE id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM technician WHERE organisation_id = ${org.id}::uuid`);
  await db.execute(sql`DELETE FROM refrigerant WHERE id = ${gas.id}::uuid`);
  await db.execute(sql`DELETE FROM "user" WHERE id = ${opUser.id}`);
  await db.execute(sql`DELETE FROM organisation WHERE id IN (${org.id}::uuid, ${destOrg.id}::uuid)`);

  await db.execute(sql`SET session_replication_role = DEFAULT`);

  console.log("\n" + "=".repeat(48));
  console.log(`${passed} passed, ${failed} failed\n`);

  await closeDb();
  if (failed > 0) process.exit(1);
}

main().catch(async (error) => {
  console.error("\nTest run crashed:\n", error);
  await closeDb();
  process.exit(1);
});
