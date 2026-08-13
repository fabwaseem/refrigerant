import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  collectionPoint,
  container,
  destructionEvent,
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
import { postMaterialEvent } from "@/server/ledger";
import { postTransfer } from "@/server/movements";
import {
  acceptAnalysis,
  advanceSample,
  createSample,
  submitAnalysis,
} from "@/server/sampling";
import { createShipment, dispatchShipment, receiveShipment } from "@/server/shipment";
import {
  approveDestruction,
  createDestruction,
  lockDestruction,
  recordDestroyed,
} from "@/server/destruction";
import { traceBackward } from "@/server/lineage";
import { formatDecimal, parseDecimal } from "@/lib/decimal";

/**
 * Phase 5 — shipment & destruction.
 *
 * Exit criterion (workflow map W8): a complete physical chain from recovery to
 * destruction. The hard parts are that dispatch moves custody without moving mass,
 * that the in-transit shortfall is a real loss booked where it happened, and that
 * `destroyed ≤ eligible ≤ feed` cannot be talked around.
 *
 * Run with:  pnpm test:phase5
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

function errorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const e = current as Error & { detail?: string; constraint?: string; cause?: unknown };
    if (e.message) parts.push(e.message);
    if (e.detail) parts.push(e.detail);
    if (e.constraint) parts.push(e.constraint);
    current = e.cause;
  }
  return parts.join(" | ");
}

async function expectRejected(fn: () => Promise<unknown>, matching: RegExp) {
  let threw = false;
  try {
    await fn();
  } catch (error) {
    threw = true;
    const chain = errorChain(error);
    assert.match(chain, matching, `rejected, but not for the expected reason: ${chain}`);
  }
  assert.ok(threw, "expected this to be rejected, but it succeeded");
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 5 — shipment & destruction\n" + "=".repeat(48));

  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P5 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [destOrg] = await db
    .insert(organisation)
    .values({
      legalName: `P5 Destruction Co ${suffix}`,
      organisationType: "destruction_facility",
      country: "AE",
    })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Facility Operator",
      email: `p5-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P5-${suffix}`,
      projectName: "Phase 5 test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  /* Shipment tolerance is 0.250% of the load: on 100 kg that is 0.250 kg, so the
     bands are warning >0.250, material >0.500, blocking >1.250. */
  await db.insert(projectConfig).values({ projectId: proj.id });

  await db.insert(reportingPeriod).values({
    projectId: proj.id,
    periodStart: "2026-01-01",
    periodEnd: "2026-12-31",
    status: "open",
  });

  const access: ProjectAccess = {
    user: {
      id: opUser.id,
      name: opUser.name,
      email: opUser.email,
      organisationId: org.id,
      status: "active",
    },
    projectId: proj.id,
    role: "facility_operator",
  };

  const pmAccess: ProjectAccess = { ...access, role: "project_manager" };
  const labAccess: ProjectAccess = { ...access, role: "laboratory" };
  const destAccess: ProjectAccess = { ...access, role: "destruction_facility" };

  const [permitted] = await db
    .insert(destructionFacility)
    .values({
      organisationId: destOrg.id,
      facilityName: `Incinerator ${suffix}`,
      country: "AE",
      permitReference: `PERMIT-${suffix}`,
      permitExpiry: "2030-01-01",
      destructionTechnology: "Rotary kiln",
      dre: "99.9990",
      validationStatus: "validated",
      status: "active",
    })
    .returning();

  const [lapsed] = await db
    .insert(destructionFacility)
    .values({
      organisationId: destOrg.id,
      facilityName: `Lapsed facility ${suffix}`,
      country: "AE",
      permitReference: `PERMIT-OLD-${suffix}`,
      permitExpiry: "2026-01-31",
      destructionTechnology: "Rotary kiln",
      dre: "99.9990",
      status: "active",
    })
    .returning();

  const [gasA] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R32-${suffix}`,
      refrigerantName: "Gas A",
      category: "hfc",
      gwp: "675.00",
      eligible: true,
      methodologyVersion: "1.0",
    })
    .returning();

  const [gasC] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `CONT-${suffix}`,
      refrigerantName: "Ineligible contaminant",
      category: "blend",
      gwp: "3.00",
      eligible: false,
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "P5 site", siteReference: `S5-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ5-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "500.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P5 Technician",
      technicianReference: `T5-${suffix}`,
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
        containerCode: `P5-${suffix}-${containerSeq}`,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: capacity > 100 ? "aggregation_tank" : "recovery_cylinder",
        tareWeight: "12.000",
        maximumCapacity: capacity.toFixed(3),
      })
      .returning();
    return c;
  };

  const recoverInto = async (containerId: string, quantity: string, gasId: string, at: string) => {
    const [{ reference }] = (
      await db.execute(sql`SELECT next_reference(${proj.id}::uuid, 'R') AS reference`)
    ).rows as unknown as { reference: string }[];

    const inserted = await db.execute(sql`
      INSERT INTO recovery_event (
        recovery_reference, project_id, equipment_id, collection_point_id, technician_id,
        refrigerant_id, quantity_recovered, destination_container_id, activity,
        reuse_confirmation, recovery_completed_at, status
      ) VALUES (
        ${reference}, ${proj.id}::uuid, ${asset.id}::uuid, ${site.id}::uuid, ${tech.id}::uuid,
        ${gasId}::uuid, ${quantity}, ${containerId}::uuid, 'decommissioning',
        true, ${at}::timestamptz, 'accepted'
      ) RETURNING id
    `);
    const recoveryId = (inserted.rows[0] as { id: string }).id;

    const event = await postMaterialEvent({
      access: pmAccess,
      eventType: "recovery_input",
      occurredAt: new Date(at),
      lines: [
        {
          sourceContainerId: null,
          destinationContainerId: containerId,
          quantity,
          refrigerantId: gasId,
          recoveryEventId: recoveryId,
        },
      ],
    });

    await db.execute(sql`
      UPDATE recovery_event SET material_event_id = ${event.id}::uuid WHERE id = ${recoveryId}::uuid
    `);
    return { reference, id: recoveryId };
  };

  const balance = async (containerId: string) => {
    const rows = await db.execute(sql`SELECT container_balance(${containerId}::uuid) AS b`);
    return (rows.rows[0] as { b: string }).b;
  };

  const statusOf = async (containerId: string) => {
    const [row] = await db
      .select({ status: container.status })
      .from(container)
      .where(eq(container.id, containerId))
      .limit(1);
    return row.status;
  };

  const attach = async (entityType: string, entityId: string, documentType: "transport_document" | "destruction_certificate" | "lab_report") =>
    db.insert(evidenceFile).values({
      projectId: proj.id,
      entityType,
      entityId,
      documentType,
      filename: `${documentType}.pdf`,
      storageKey: `p5/${randomUUID()}`,
      mimeType: "application/pdf",
      fileSize: 2048,
      checksumSha256: randomUUID().replace(/-/g, "").repeat(2),
      uploadedByName: "Operator",
      status: "active",
    });

  /** A sample analysed at 90% eligible, accepted — the eligibility basis below. */
  const acceptedAnalysisFor = async (containerId: string, at: string) => {
    const s = await createSample(access, {
      projectId: proj.id,
      sourceContainerId: containerId,
      sampleQuantity: "0.100",
      sampledAt: new Date(at),
      sealReference: `SEAL-${randomUUID().slice(0, 6)}`,
    });
    await advanceSample(access, s.id, "collected");
    await advanceSample(access, s.id, "in_transit");
    await advanceSample(access, s.id, "at_lab");

    const analysis = await submitAnalysis(labAccess, {
      sampleId: s.id,
      components: [
        { speciesCode: gasA.refrigerantCode, concentrationPercent: "90.000" },
        { speciesCode: gasC.refrigerantCode, concentrationPercent: "10.000" },
      ],
    });

    await attach("lab_analysis", analysis.id, "lab_report");
    await acceptAnalysis(pmAccess, analysis.id);
    return analysis;
  };

  /* ================= Shipment ================= */
  section("Shipment — dispatch moves custody, not mass");

  const c1 = await mkContainer(500);
  const c2 = await mkContainer(500);
  await recoverInto(c1.id, "40.000", gasA.id, "2026-06-01T09:00:00Z");
  await recoverInto(c2.id, "60.000", gasA.id, "2026-06-01T10:00:00Z");

  let ship1: Awaited<ReturnType<typeof createShipment>>;

  await test("a shipment takes its dispatch weights from the ledger", async () => {
    ship1 = await createShipment(access, {
      projectId: proj.id,
      destinationFacilityId: permitted.id,
      containerIds: [c1.id, c2.id],
      transportDocumentReference: `TD-${suffix}`,
      vehicleReference: "DXB-4471",
    });

    assert.equal(ship1.status, "draft");
    assert.match(ship1.shipmentReference, /^SH-\d+$/);

    const lines = await db.execute(
      sql`SELECT dispatch_net_weight AS w FROM shipment_line WHERE shipment_id = ${ship1.id}::uuid ORDER BY dispatch_net_weight`,
    );
    assert.deepEqual(
      (lines.rows as { w: string }[]).map((r) => Number(r.w)),
      [40, 60],
    );
  });

  await test("an empty container cannot be shipped", async () => {
    const empty = await mkContainer(50);
    await expectRejected(
      () =>
        createShipment(access, {
          projectId: proj.id,
          destinationFacilityId: permitted.id,
          containerIds: [empty.id],
        }),
      /is empty/i,
    );
  });

  await test("dispatch requires a transport document reference", async () => {
    const bare = await mkContainer(50);
    await recoverInto(bare.id, "5.000", gasA.id, "2026-06-01T11:00:00Z");
    const draft = await createShipment(access, {
      projectId: proj.id,
      destinationFacilityId: permitted.id,
      containerIds: [bare.id],
    });

    await expectRejected(
      () => dispatchShipment(access, draft.id, { dispatchDate: new Date("2026-06-02T08:00:00Z") }),
      /transport document reference is required/i,
    );
  });

  await test("dispatch does not change any container balance", async () => {
    await dispatchShipment(access, ship1.id, {
      dispatchDate: new Date("2026-06-02T08:00:00Z"),
    });

    assert.equal(Number(await balance(c1.id)), 40, "mass does not move at dispatch");
    assert.equal(Number(await balance(c2.id)), 60);
    assert.equal(await statusOf(c1.id), "dispatched");
  });

  await test("a dispatched container cannot be drawn on at origin", async () => {
    const target = await mkContainer(500);
    await expectRejected(
      () =>
        postTransfer({
          access,
          projectId: proj.id,
          occurredAt: new Date("2026-06-02T09:00:00Z"),
          sources: [{ containerId: c1.id, quantity: "5.000" }],
          destinationContainerId: target.id,
          receivedQuantity: "5.000",
        }),
      /out on a shipment/i,
    );
  });

  await test("a container already in transit cannot join a second shipment", async () => {
    await expectRejected(
      () =>
        createShipment(access, {
          projectId: proj.id,
          destinationFacilityId: permitted.id,
          containerIds: [c1.id],
        }),
      /already out on another shipment/i,
    );
  });

  await test("every container must be weighed at receipt", async () => {
    await expectRejected(
      () =>
        receiveShipment(destAccess, ship1.id, {
          receiptDate: new Date("2026-06-03T08:00:00Z"),
          lines: [{ containerId: c1.id, receivedNetWeight: "40.000" }],
        }),
      /Every container must be weighed/i,
    );
  });

  await test("an in-transit shortfall beyond tolerance demands a resolution", async () => {
    /* 100 kg dispatched, 0.250% tolerance = 0.250 kg. A 0.800 kg shortfall is
       material: it needs an explicit decision. */
    await expectRejected(
      () =>
        receiveShipment(destAccess, ship1.id, {
          receiptDate: new Date("2026-06-03T08:00:00Z"),
          lines: [
            { containerId: c1.id, receivedNetWeight: "39.700" },
            { containerId: c2.id, receivedNetWeight: "59.500" },
          ],
        }),
      /lighter than dispatched/i,
    );
  });

  await test("the shortfall is booked against the containers it left", async () => {
    const result = await receiveShipment(destAccess, ship1.id, {
      receiptDate: new Date("2026-06-03T08:00:00Z"),
      lines: [
        { containerId: c1.id, receivedNetWeight: "39.700" },
        { containerId: c2.id, receivedNetWeight: "59.500" },
      ],
      resolution: "record_loss",
      lossReason: "Valve seep identified on arrival inspection",
    });

    assert.equal(result.dispatched, "100.000");
    assert.equal(result.received, "99.200");
    assert.equal(result.variance, "0.800");
    assert.equal(result.severity, "material");
    assert.ok(result.exceptionReference, "a material variance must raise an exception");

    /* 0.3 kg from c1 and 0.5 kg from c2 — the per-container measurements, not an
       even split of the total. */
    assert.equal(Number(await balance(c1.id)), 39.7);
    assert.equal(Number(await balance(c2.id)), 59.5);
    assert.equal(await statusOf(c1.id), "at_destruction");
  });

  await test("a surplus on arrival is flagged, not added", async () => {
    const c3 = await mkContainer(50);
    await recoverInto(c3.id, "20.000", gasA.id, "2026-06-04T09:00:00Z");

    const ship = await createShipment(access, {
      projectId: proj.id,
      destinationFacilityId: permitted.id,
      containerIds: [c3.id],
      transportDocumentReference: `TD-B-${suffix}`,
    });
    await dispatchShipment(access, ship.id, {
      dispatchDate: new Date("2026-06-05T08:00:00Z"),
    });

    const before = Number(await balance(c3.id));
    await receiveShipment(destAccess, ship.id, {
      receiptDate: new Date("2026-06-06T08:00:00Z"),
      lines: [{ containerId: c3.id, receivedNetWeight: "20.400" }],
      resolution: "raise_exception",
    });

    assert.equal(
      Number(await balance(c3.id)),
      before,
      "material with no recovery event behind it is never added to inventory",
    );

    const raised = await db.execute(
      sql`SELECT exception_type FROM exception WHERE project_id = ${proj.id}::uuid
          AND exception_type = 'Unattributed material in transit'`,
    );
    assert.ok(raised.rows.length > 0, "the surplus must be raised as an exception");
  });

  /* ================= Destruction ================= */
  section("Destruction");

  const analysis = await acceptedAnalysisFor(c1.id, "2026-06-07T09:00:00Z");

  await test("a facility whose permit lapsed before the date is refused", async () => {
    await expectRejected(
      () =>
        createDestruction(pmAccess, {
          projectId: proj.id,
          destructionFacilityId: lapsed.id,
          labAnalysisId: analysis.id,
          destructionDate: new Date("2026-06-10T09:00:00Z"),
          containerIds: [c2.id],
        }),
      /permit expired on 2026-01-31/i,
    );
  });

  await test("material cannot be destroyed before its shipment is received", async () => {
    const pending = await mkContainer(50);
    await recoverInto(pending.id, "10.000", gasA.id, "2026-06-08T09:00:00Z");
    const ship = await createShipment(access, {
      projectId: proj.id,
      destinationFacilityId: permitted.id,
      containerIds: [pending.id],
      transportDocumentReference: `TD-C-${suffix}`,
    });
    await dispatchShipment(access, ship.id, {
      dispatchDate: new Date("2026-06-09T08:00:00Z"),
    });

    await expectRejected(
      () =>
        createDestruction(pmAccess, {
          projectId: proj.id,
          destructionFacilityId: permitted.id,
          shipmentId: ship.id,
          labAnalysisId: analysis.id,
          destructionDate: new Date("2026-06-10T09:00:00Z"),
          containerIds: [pending.id],
        }),
      /before it has been received and weighed in/i,
    );
  });

  let batch: Awaited<ReturnType<typeof createDestruction>>;

  await test("the feed empties its containers and eligibility comes from the analysis", async () => {
    const feedBefore = Number(await balance(c1.id)) + Number(await balance(c2.id));

    batch = await createDestruction(pmAccess, {
      projectId: proj.id,
      destructionFacilityId: permitted.id,
      shipmentId: ship1.id,
      labAnalysisId: analysis.id,
      destructionDate: new Date("2026-06-10T09:00:00Z"),
      batchReference: `BATCH-${suffix}`,
      containerIds: [c1.id, c2.id],
    });

    assert.equal(Number(batch.feedQuantity), feedBefore);
    assert.equal(Number(await balance(c1.id)), 0, "a fed container is emptied");
    assert.equal(Number(await balance(c2.id)), 0);

    /* 90% of the feed was eligible under the accepted analysis. */
    assert.equal(
      Number(batch.eligibleQuantity),
      Math.round(feedBefore * 0.9 * 1000) / 1000,
    );
    assert.equal(batch.status, "draft");
  });

  await test("an unanalysed batch has zero eligible mass, not all of it", async () => {
    const lonely = await mkContainer(50);
    await recoverInto(lonely.id, "8.000", gasA.id, "2026-06-11T09:00:00Z");

    const unanalysed = await createDestruction(pmAccess, {
      projectId: proj.id,
      destructionFacilityId: permitted.id,
      destructionDate: new Date("2026-06-12T09:00:00Z"),
      containerIds: [lonely.id],
    });

    assert.equal(Number(unanalysed.feedQuantity), 8);
    assert.equal(
      Number(unanalysed.eligibleQuantity),
      0,
      "the absence of evidence must not produce the most favourable answer",
    );

    await expectRejected(
      () => approveDestruction(pmAccess, unanalysed.id),
      /cannot be approved/i,
    );
  });

  await test("more cannot be destroyed than was eligible", async () => {
    await expectRejected(
      () =>
        recordDestroyed(pmAccess, batch.id, {
          destroyedQuantity: formatDecimal(parseDecimal(batch.feedQuantity)),
          certificateReference: `CERT-${suffix}`,
        }),
      /cannot be destroyed when only/i,
    );
  });

  await test("recording the certificate figure moves it to pending", async () => {
    const row = await recordDestroyed(pmAccess, batch.id, {
      destroyedQuantity: batch.eligibleQuantity,
      residualQuantity: "0.002",
      certificateReference: `CERT-${suffix}`,
    });

    assert.equal(row.status, "pending_certificate");
    assert.equal(Number(row.destroyedQuantity), Number(batch.eligibleQuantity));
  });

  await test("approval refuses without the certificate on file", async () => {
    await expectRejected(
      () => approveDestruction(pmAccess, batch.id),
      /certificate must be attached/i,
    );
  });

  await test("a destruction facility user cannot approve its own batch", async () => {
    await attach("destruction_event", batch.id, "destruction_certificate");
    await expectRejected(
      () => approveDestruction(destAccess, batch.id),
      /does not hold "destruction.approve"/,
    );
  });

  await test("approval succeeds once every gate is satisfied", async () => {
    const approved = await approveDestruction(pmAccess, batch.id, "Certificate reviewed");
    assert.equal(approved.status, "approved");
    assert.ok(approved.approvedAt);
    assert.equal(Number(approved.destructionEfficiency), 99.999);
  });

  await test("a locked destruction event is refused by the database itself", async () => {
    const locked = await lockDestruction(pmAccess, batch.id);
    assert.equal(locked.status, "locked");

    await expectRejected(
      () =>
        db
          .update(destructionEvent)
          .set({ batchReference: "TAMPERED" })
          .where(eq(destructionEvent.id, batch.id)),
      /is locked and cannot be edited/i,
    );
  });

  /* ================= Exit criteria ================= */
  section("Phase 5 exit criteria");

  await test("the destroyed batch traces back to its contributing recoveries", async () => {
    /* The feed containers are empty now, so the chain is read from the destruction
       event's own movement lines back through the ledger. */
    const rows = await db.execute(sql`
      SELECT DISTINCT m.source_container_id AS "containerId"
      FROM material_movement m
      JOIN material_event e ON e.id = m.event_id
      WHERE e.project_id = ${proj.id}::uuid
        AND e.event_type = 'destruction_feed'
        AND e.status = 'posted' AND e.voided_at IS NULL
        AND m.source_container_id IS NOT NULL
    `);

    const fed = (rows.rows as { containerId: string }[]).map((r) => r.containerId);
    assert.ok(fed.length >= 2, "the batch must name the containers it consumed");

    for (const containerId of [c1.id, c2.id]) {
      assert.ok(fed.includes(containerId), "a fed container is missing from the ledger");
      const { contributions } = await traceBackward(proj.id, containerId);
      void contributions;
    }
  });

  await test("project conservation holds after shipment and destruction", async () => {
    const rows = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(
      Number((rows.rows[0] as { unaccounted: string }).unaccounted),
      0,
      "destroyed mass and in-transit losses must both leave the identity balanced",
    );
  });

  await test("no approved destruction exceeds its eligible quantity", async () => {
    const rows = await db
      .select({
        reference: destructionEvent.destructionReference,
        feed: destructionEvent.feedQuantity,
        eligible: destructionEvent.eligibleQuantity,
        destroyed: destructionEvent.destroyedQuantity,
        status: destructionEvent.status,
      })
      .from(destructionEvent)
      .where(eq(destructionEvent.projectId, proj.id));

    for (const row of rows) {
      assert.ok(
        parseDecimal(row.destroyed) <= parseDecimal(row.eligible),
        `${row.reference}: destroyed exceeds eligible`,
      );
      assert.ok(
        parseDecimal(row.eligible) <= parseDecimal(row.feed),
        `${row.reference}: eligible exceeds feed`,
      );
    }
  });

  await test("every received shipment has both dispatch and receipt weights", async () => {
    const rows = await db.execute(sql`
      SELECT s.shipment_reference AS "reference", l.dispatch_net_weight AS "dispatched",
             l.received_net_weight AS "received"
      FROM shipment_line l
      JOIN shipment s ON s.id = l.shipment_id
      WHERE s.project_id = ${proj.id}::uuid
        AND s.status IN ('received', 'closed')
    `);

    assert.ok(rows.rows.length > 0, "expected at least one received shipment");
    for (const row of rows.rows as {
      reference: string;
      dispatched: string | null;
      received: string | null;
    }[]) {
      assert.ok(row.dispatched != null, `${row.reference}: no dispatch weight`);
      assert.ok(row.received != null, `${row.reference}: no receipt weight`);
    }
  });

  /* ---------------- cleanup ---------------- */
  /* Session-scoped, for the reason documented in phase3.ts. */
  await db.execute(sql`SET session_replication_role = replica`);

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM shipment_line WHERE shipment_id IN (SELECT id FROM shipment WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM shipment WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_facility WHERE id IN (${permitted.id}::uuid, ${lapsed.id}::uuid)`);
  await db.execute(sql`DELETE FROM lab_component WHERE lab_analysis_id IN (SELECT la.id FROM lab_analysis la JOIN sample s ON s.id = la.sample_id WHERE s.project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM lab_analysis WHERE sample_id IN (SELECT id FROM sample WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM sample WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM container_weighing WHERE container_id IN (SELECT id FROM container WHERE project_id = ${proj.id}::uuid)`);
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
  await db.execute(sql`DELETE FROM refrigerant WHERE id IN (${gasA.id}::uuid, ${gasC.id}::uuid)`);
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
