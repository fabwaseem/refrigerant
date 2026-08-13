import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  collectionPoint,
  container,
  equipment,
  exception,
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
import { postSplit, postTransfer, recordReceipt, reverseEvent } from "@/server/movements";
import {
  apportionedComposition,
  contributingRecoveries,
  traceBackward,
  traceForward,
} from "@/server/lineage";
import {
  containerLineageGraph,
  getContainerByCode,
  listContainers,
} from "@/server/queries/containers";
import { getMovementByReference, listMovements } from "@/server/queries/movements";
import { formatDecimal, parseDecimal } from "@/lib/decimal";

/**
 * Phase 3 — inventory & chain of custody.
 *
 * Implements the acceptance scenarios in LINEAGE_AND_MASS_BALANCE_SPEC §6 and plan
 * §24.3. The phase exit criteria are the two hard ones:
 *
 *   - any container's balance can be recreated entirely from its ledger;
 *   - any destination batch traces back to all contributing recoveries.
 *
 * Run with:  pnpm test:phase3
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
  console.log("\nPhase 3 — inventory & chain of custody\n" + "=".repeat(48));

  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P3 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Facility Operator",
      email: `p3-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P3-${suffix}`,
      projectName: "Phase 3 test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  /*
   * Default tolerances, so the severity bands below are:
   *   transfer  0.300 kg → warning >0.300, material >0.600, blocking >1.500
   *   receipt   0.500 kg → warning >0.500, material >1.000, blocking >2.500
   */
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

  const [gasA] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R134a-${suffix}`,
      refrigerantName: "Gas A",
      category: "hfc",
      gwp: "1430",
      methodologyVersion: "1.0",
    })
    .returning();

  const [gasB] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R410A-${suffix}`,
      refrigerantName: "Gas B",
      category: "blend",
      gwp: "2088",
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "P3 site", siteReference: `S3-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ3-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "200.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P3 Technician",
      technicianReference: `T3-${suffix}`,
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
        containerCode: `P3-${suffix}-${containerSeq}`,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: capacity > 100 ? "aggregation_tank" : "recovery_cylinder",
        tareWeight: "12.000",
        maximumCapacity: capacity.toFixed(3),
      })
      .returning();
    return c;
  };

  /** Creates an accepted recovery straight into a cylinder, via the ledger. */
  const recoverInto = async (
    containerId: string,
    quantity: string,
    gasId: string,
    at: string,
  ) => {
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

    return { recoveryId, reference };
  };

  const balance = async (id: string) => {
    const r = await db.execute(sql`SELECT container_balance(${id}::uuid) AS b`);
    return String((r.rows[0] as { b: string }).b);
  };

  const unaccounted = async () => {
    const r = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS u`,
    );
    return Number((r.rows[0] as { u: string }).u);
  };

  /* ================= L-01 simple path ================= */
  section("L-01 · Simple path — recovery → cylinder → destruction");

  const c1 = await mkContainer(50);
  await recoverInto(c1.id, "10.000", gasA.id, "2026-02-01T09:00:00Z");

  await test("recovery input lands in the cylinder", async () => {
    assert.equal(Number(await balance(c1.id)), 10);
  });

  await test("destruction feed consumes the cylinder", async () => {
    await postMaterialEvent({
      access: pmAccess,
      eventType: "destruction_feed",
      occurredAt: new Date("2026-02-10T09:00:00Z"),
      lines: [{ sourceContainerId: c1.id, destinationContainerId: null, quantity: "10.000" }],
    });
    assert.equal(Number(await balance(c1.id)), 0);
  });

  await test("forward trace reaches the destruction account", async () => {
    const { destroyed } = await traceForward(proj.id, c1.id);
    assert.equal(formatDecimal(destroyed), "10.000");
  });

  /* ================= L-02 consolidation ================= */
  section("L-02 · Consolidation — two cylinders into one tank");

  const c2 = await mkContainer(50);
  const c3 = await mkContainer(50);
  const t1 = await mkContainer(500);

  const r2 = await recoverInto(c2.id, "8.000", gasA.id, "2026-03-01T09:00:00Z");
  const r3 = await recoverInto(c3.id, "12.000", gasB.id, "2026-03-02T09:00:00Z");

  await test("a clean consolidation moves everything", async () => {
    const result = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-03-05T09:00:00Z"),
      sources: [
        { containerId: c2.id, quantity: "8.000" },
        { containerId: c3.id, quantity: "12.000" },
      ],
      destinationContainerId: t1.id,
      receivedQuantity: "20.000",
    });

    assert.equal(result.variance, "0.000");
    assert.equal(result.severity, "informational");
    assert.equal(Number(await balance(c2.id)), 0);
    assert.equal(Number(await balance(c3.id)), 0);
    assert.equal(Number(await balance(t1.id)), 20);
  });

  await test("the tank traces back to BOTH cylinders", async () => {
    const { visited } = await traceBackward(proj.id, t1.id);
    assert.ok(visited.includes(c2.id), "cylinder 2 missing from lineage");
    assert.ok(visited.includes(c3.id), "cylinder 3 missing from lineage");
  });

  await test("the tank traces back to both recovery events", async () => {
    const recoveries = await contributingRecoveries(proj.id, t1.id);
    const refs = recoveries.map((r) => r.reference);
    assert.ok(refs.includes(r2.reference), `${r2.reference} missing`);
    assert.ok(refs.includes(r3.reference), `${r3.reference} missing`);
  });

  await test("composition is apportioned 8/12 across the two gases", async () => {
    const composition = await apportionedComposition(proj.id, t1.id);
    const byCode = new Map(composition.map((c) => [c.code, c.quantity]));
    assert.equal(byCode.get(gasA.refrigerantCode), "8.000");
    assert.equal(byCode.get(gasB.refrigerantCode), "12.000");
  });

  /* ================= L-13 partial transfer ================= */
  section("L-13 · Partial transfer");

  const c4 = await mkContainer(50);
  await recoverInto(c4.id, "10.000", gasA.id, "2026-03-10T09:00:00Z");

  await test("a partial transfer leaves the remainder behind", async () => {
    const t2 = await mkContainer(500);
    await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-03-11T09:00:00Z"),
      sources: [{ containerId: c4.id, quantity: "6.000" }],
      destinationContainerId: t2.id,
      receivedQuantity: "6.000",
    });
    assert.equal(Number(await balance(c4.id)), 4, "4 kg must remain in the source");
    assert.equal(Number(await balance(t2.id)), 6);
  });

  /* ================= L-04 split ================= */
  section("L-04 · Split — one tank into two cylinders");

  const t3 = await mkContainer(500);
  const c5 = await mkContainer(50);
  const c6 = await mkContainer(50);
  const cA = await mkContainer(50);
  const cB = await mkContainer(50);

  await recoverInto(cA.id, "8.000", gasA.id, "2026-04-01T09:00:00Z");
  await recoverInto(cB.id, "12.000", gasB.id, "2026-04-02T09:00:00Z");

  await test("the tank is filled from two sources 40/60", async () => {
    await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-04-03T09:00:00Z"),
      sources: [
        { containerId: cA.id, quantity: "8.000" },
        { containerId: cB.id, quantity: "12.000" },
      ],
      destinationContainerId: t3.id,
      receivedQuantity: "20.000",
    });
    assert.equal(Number(await balance(t3.id)), 20);
  });

  await test("a split distributes the tank across two cylinders", async () => {
    await postSplit({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-04-04T09:00:00Z"),
      sourceContainerId: t3.id,
      destinations: [
        { containerId: c5.id, quantity: "8.000" },
        { containerId: c6.id, quantity: "12.000" },
      ],
    });
    assert.equal(Number(await balance(t3.id)), 0);
    assert.equal(Number(await balance(c5.id)), 8);
    assert.equal(Number(await balance(c6.id)), 12);
  });

  await test("a split cylinder inherits the mixture proportionally", async () => {
    /* c5 holds 8 kg drawn from a 40% A / 60% B tank, so ~3.2 A and ~4.8 B —
       NOT 8 kg of whichever gas happened to arrive first. */
    const composition = await apportionedComposition(proj.id, c5.id);
    const byCode = new Map(composition.map((c) => [c.code, Number(c.quantity)]));

    assert.ok(
      Math.abs((byCode.get(gasA.refrigerantCode) ?? 0) - 3.2) < 0.01,
      `expected ~3.2 kg of gas A, got ${byCode.get(gasA.refrigerantCode)}`,
    );
    assert.ok(
      Math.abs((byCode.get(gasB.refrigerantCode) ?? 0) - 4.8) < 0.01,
      `expected ~4.8 kg of gas B, got ${byCode.get(gasB.refrigerantCode)}`,
    );
  });

  /* ================= L-03 multi-stage ================= */
  section("L-03 · Multi-stage lineage");

  await test("lineage survives an intermediate hop", async () => {
    const t4 = await mkContainer(500);
    await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-04-10T09:00:00Z"),
      sources: [{ containerId: c5.id, quantity: "8.000" }],
      destinationContainerId: t4.id,
      receivedQuantity: "8.000",
    });

    const recoveries = await contributingRecoveries(proj.id, t4.id);
    assert.ok(
      recoveries.length >= 2,
      `T4 should trace through T3 back to 2 recoveries, found ${recoveries.length}`,
    );
  });

  /* ================= L-05 discrepancy ================= */
  section("L-05 · Discrepancy and tolerance bands");

  await test("a variance within tolerance posts silently as loss", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-05-01T09:00:00Z");

    const result = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-05-02T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "10.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "9.800",
    });

    assert.equal(result.severity, "informational");
    assert.equal(result.exceptionReference, undefined, "no exception below tolerance");
    assert.equal(Number(await balance(src.id)), 0, "source fully debited including loss");
    assert.equal(Number(await balance(dst.id)), 9.8);
  });

  await test("a variance above tolerance demands an explicit resolution", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-05-05T09:00:00Z");

    await expectRejected(
      () =>
        postTransfer({
          access,
          projectId: proj.id,
          occurredAt: new Date("2026-05-06T09:00:00Z"),
          sources: [{ containerId: src.id, quantity: "10.000" }],
          destinationContainerId: dst.id,
          receivedQuantity: "9.500",
        }),
      /exceeds the .* tolerance/,
    );

    assert.equal(Number(await balance(src.id)), 10, "nothing may post on refusal");
  });

  await test("with a resolution it posts and raises an exception", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-05-08T09:00:00Z");

    const result = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-05-09T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "10.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "9.500",
      resolution: "record_loss",
      lossReason: "Confirmed vent during coupling",
    });

    assert.equal(result.severity, "warning");
    assert.ok(result.exceptionReference, "an exception must be raised above tolerance");

    const [raised] = await db
      .select()
      .from(exception)
      .where(eq(exception.exceptionReference, result.exceptionReference!));
    assert.equal(raised.severity, "warning");
    assert.equal(raised.status, "open");
  });

  await test("a blocking variance cannot be waved through as loss", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-05-12T09:00:00Z");

    await expectRejected(
      () =>
        postTransfer({
          access,
          projectId: proj.id,
          occurredAt: new Date("2026-05-13T09:00:00Z"),
          sources: [{ containerId: src.id, quantity: "10.000" }],
          destinationContainerId: dst.id,
          receivedQuantity: "6.000",
          resolution: "record_loss",
        }),
      /too large to accept as a loss/,
    );
  });

  await test("mass cannot be created by a destination over-reading", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-05-15T09:00:00Z");

    await expectRejected(
      () =>
        postTransfer({
          access,
          projectId: proj.id,
          occurredAt: new Date("2026-05-16T09:00:00Z"),
          sources: [{ containerId: src.id, quantity: "10.000" }],
          destinationContainerId: dst.id,
          receivedQuantity: "11.000",
        }),
      /Mass cannot be created/,
    );
  });

  /* ================= Receipt ================= */
  section("Facility receipt");

  await test("a receipt shortfall books a loss and raises an exception", async () => {
    const cyl = await mkContainer(50);
    await recoverInto(cyl.id, "10.000", gasA.id, "2026-06-01T09:00:00Z");

    const result = await recordReceipt({
      access,
      projectId: proj.id,
      containerId: cyl.id,
      occurredAt: new Date("2026-06-02T09:00:00Z"),
      grossWeight: "21.200",
      tareWeight: "12.000",
    });

    assert.equal(result.expected, "10.000");
    assert.equal(result.measuredNet, "9.200");
    assert.equal(result.variance, "0.800");
    /* Receipt tolerance is 0.500 kg. Bands: ≤0.500 informational,
       ≤1.000 (2×) warning, ≤2.500 (5×) material, beyond that blocking.
       0.800 therefore lands in warning. */
    assert.equal(result.severity, "warning");
    assert.ok(result.exceptionReference);
    assert.equal(
      Number(await balance(cyl.id)),
      9.2,
      "the ledger must now agree with the scale",
    );
  });

  await test("a larger shortfall escalates to a period-blocking severity", async () => {
    const cyl = await mkContainer(50);
    await recoverInto(cyl.id, "10.000", gasA.id, "2026-06-10T09:00:00Z");

    // 1.800 kg short: above 2× tolerance, within 5× → material, which refuses a
    // reporting-period lock while it stays open.
    const result = await recordReceipt({
      access,
      projectId: proj.id,
      containerId: cyl.id,
      occurredAt: new Date("2026-06-11T09:00:00Z"),
      grossWeight: "20.200",
      tareWeight: "12.000",
    });

    assert.equal(result.variance, "1.800");
    assert.equal(result.severity, "material");
  });

  await test("a surplus at receipt is flagged, not silently added", async () => {
    const cyl = await mkContainer(50);
    await recoverInto(cyl.id, "10.000", gasA.id, "2026-06-05T09:00:00Z");

    const result = await recordReceipt({
      access,
      projectId: proj.id,
      containerId: cyl.id,
      occurredAt: new Date("2026-06-06T09:00:00Z"),
      grossWeight: "23.000",
      tareWeight: "12.000",
    });

    assert.equal(result.measuredNet, "11.000");
    assert.equal(
      Number(await balance(cyl.id)),
      10,
      "unattributed surplus must NOT enter the ledger",
    );
  });

  /* ================= L-10 reversal ================= */
  section("L-10 · Controlled reversal");

  await test("a reversal restores the source and leaves the original posted", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-07-01T09:00:00Z");

    const transfer = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-07-02T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "6.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "6.000",
    });

    assert.equal(Number(await balance(src.id)), 4);

    await reverseEvent(
      pmAccess,
      proj.id,
      transfer.eventId,
      "Recorded against the wrong destination tank during shift handover.",
    );

    assert.equal(Number(await balance(src.id)), 10, "source restored");
    assert.equal(Number(await balance(dst.id)), 0, "destination unwound");

    const r = await db.execute(
      sql`SELECT status FROM material_event WHERE id = ${transfer.eventId}::uuid`,
    );
    assert.equal(
      (r.rows[0] as { status: string }).status,
      "posted",
      "the original must remain posted, not edited",
    );
  });

  await test("L-10b · a reversal does NOT un-lose recorded loss", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "10.000", gasA.id, "2026-07-10T09:00:00Z");

    const transfer = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-07-11T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "10.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "9.800",
    });

    await reverseEvent(
      pmAccess,
      proj.id,
      transfer.eventId,
      "Transfer recorded against the wrong tank; reversing the movement.",
    );

    /* 9.8 comes back; the 0.2 that physically escaped does not. Reversing a
       transfer cannot un-vent refrigerant — correcting the loss is a separate
       adjustment with its own reason. */
    assert.equal(Number(await balance(src.id)), 9.8);
    assert.equal(Number(await balance(dst.id)), 0);
  });

  await test("a reversal demands a substantive reason", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "5.000", gasA.id, "2026-07-20T09:00:00Z");

    const transfer = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-07-21T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "5.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "5.000",
    });

    await expectRejected(
      () => reverseEvent(pmAccess, proj.id, transfer.eventId, "oops"),
      /substantive reason/,
    );
  });

  await test("a facility operator cannot reverse a posted event", async () => {
    const src = await mkContainer(50);
    const dst = await mkContainer(500);
    await recoverInto(src.id, "5.000", gasA.id, "2026-07-25T09:00:00Z");

    const transfer = await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-07-26T09:00:00Z"),
      sources: [{ containerId: src.id, quantity: "5.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "5.000",
    });

    await expectRejected(
      () =>
        reverseEvent(
          access,
          proj.id,
          transfer.eventId,
          "Attempting a reversal without the permission to do so.",
        ),
      /does not hold "movement\.reverse"/,
    );
  });

  /* ================= L-11 as-of balance ================= */
  section("L-11 · Historical balance");

  await test("balance as of a past date ignores later movements", async () => {
    const cyl = await mkContainer(50);
    await recoverInto(cyl.id, "10.000", gasA.id, "2026-08-01T09:00:00Z");

    const dst = await mkContainer(500);
    await postTransfer({
      access,
      projectId: proj.id,
      occurredAt: new Date("2026-08-20T09:00:00Z"),
      sources: [{ containerId: cyl.id, quantity: "4.000" }],
      destinationContainerId: dst.id,
      receivedQuantity: "4.000",
    });

    const now = await db.execute(sql`SELECT container_balance(${cyl.id}::uuid) AS b`);
    const then = await db.execute(
      sql`SELECT container_balance(${cyl.id}::uuid, '2026-08-10T00:00:00Z'::timestamptz) AS b`,
    );

    assert.equal(Number((now.rows[0] as { b: string }).b), 6);
    assert.equal(
      Number((then.rows[0] as { b: string }).b),
      10,
      "the transfer happened after the as-of date",
    );
  });

  /* ================= Screen read models ================= */
  section("Read models behind the container & movement screens");

  await test("the container list derives every balance from the ledger", async () => {
    const rows = await listContainers(proj.id);
    const byCode = new Map(rows.map((r) => [r.code, r]));

    for (const c of [c2, c3, t1]) {
      const row = byCode.get(c.containerCode);
      assert.ok(row, `${c.containerCode} missing from the list`);
      assert.equal(
        row.balance,
        Number(await balance(c.id)),
        `${c.containerCode}: list balance disagrees with container_balance()`,
      );
    }

    /* The consolidation tank holds two gases; the label must say so rather than
       naming one of them and quietly dropping the other. */
    assert.equal(byCode.get(t1.containerCode)?.contents, "Mixed");
    assert.equal(byCode.get(c2.containerCode)?.contents, "—", "an emptied cylinder holds nothing");
  });

  await test("the ledger view's running total lands on the derived balance", async () => {
    const detail = await getContainerByCode(proj.id, t1.containerCode);
    assert.ok(detail, "tank not found by code");
    assert.ok(detail.ledger.length >= 2, "expected both consolidation lines");
    assert.equal(
      detail.ledger.at(-1)?.balance,
      detail.balance,
      "the running total shown on screen must reach container_balance()",
    );
    assert.equal(detail.balance, Number(await balance(t1.id)));
  });

  await test("the movement list shows one row per event, not per line", async () => {
    const rows = await listMovements(proj.id);
    const consolidation = rows.find(
      (r) => r.sources.includes(c2.containerCode) && r.sources.includes(c3.containerCode),
    );
    assert.ok(consolidation, "the two-cylinder consolidation is missing");
    assert.equal(consolidation.eventType, "consolidation");
    assert.equal(consolidation.quantity, 20, "both lines must be summed into one row");
    assert.equal(consolidation.destination, t1.containerCode);
    assert.equal(
      rows.filter((r) => r.reference === consolidation.reference).length,
      1,
      "a two-line event must not appear twice",
    );
  });

  await test("a movement detail balances inputs against outputs plus loss", async () => {
    const rows = await listMovements(proj.id);
    for (const row of rows) {
      const detail = await getMovementByReference(proj.id, row.reference);
      assert.ok(detail, `${row.reference} not found by reference`);

      const received = detail.lines.reduce((a, l) => a + Number(l.quantity), 0);
      const lost = detail.lines.reduce((a, l) => a + Number(l.lossQuantity), 0);
      assert.equal(
        Math.round((received + lost) * 1000),
        Math.round((row.quantity + row.loss) * 1000),
        `${row.reference}: the detail page and the list disagree`,
      );
    }
  });

  await test("the lineage graph draws an edge for every contributing recovery", async () => {
    const graph = await containerLineageGraph(proj.id, t1.id);
    const recoveries = graph.nodes.filter((n) => n.kind === "recovery");
    assert.equal(recoveries.length, 2, "both recovery events must appear as nodes");

    /* An edge with no node at either end renders as nothing at all, which is worse
       than an error: the graph silently under-reports the chain of custody. */
    const ids = new Set(graph.nodes.map((n) => n.id));
    for (const edge of graph.edges) {
      assert.ok(ids.has(edge.source), `edge source ${edge.source} has no node`);
      assert.ok(ids.has(edge.target), `edge target ${edge.target} has no node`);
    }
    assert.ok(graph.edges.length >= 4, "two recoveries plus two transfers into the tank");
  });

  /* ================= Exit criteria ================= */
  section("Phase 3 exit criteria");

  await test("every container's balance is reproducible from its own ledger", async () => {
    const rows = await db.execute(sql`
      SELECT
        c.id,
        c.container_code AS code,
        container_balance(c.id) AS derived,
        COALESCE((
          SELECT SUM(
              CASE WHEN m.destination_container_id = c.id THEN m.quantity ELSE 0 END
            - CASE WHEN m.source_container_id      = c.id THEN m.quantity ELSE 0 END
            - CASE WHEN m.source_container_id      = c.id THEN m.loss_quantity ELSE 0 END
          )
          FROM material_movement m
          JOIN material_event e ON e.id = m.event_id
          WHERE e.status = 'posted' AND e.voided_at IS NULL
            AND (m.source_container_id = c.id OR m.destination_container_id = c.id)
        ), 0) AS recomputed
      FROM container c
      WHERE c.project_id = ${proj.id}::uuid
    `);

    for (const row of rows.rows as { code: string; derived: string; recomputed: string }[]) {
      assert.equal(
        Number(row.derived),
        Number(row.recomputed),
        `${row.code} balance does not match a fresh recomputation`,
      );
    }
  });

  await test("project conservation holds after every scenario above", async () => {
    assert.equal(
      await unaccounted(),
      0,
      "every kilogram must be held, destroyed or recorded as loss",
    );
  });

  await test("lineage terminates for every container", async () => {
    const all = await db
      .select({ id: container.id })
      .from(container)
      .where(eq(container.projectId, proj.id));

    for (const c of all) {
      const { contributions } = await traceBackward(proj.id, c.id);
      assert.ok(Array.isArray(contributions));
    }
  });

  await test("attributed contributions never exceed the container balance", async () => {
    const all = await db
      .select({ id: container.id, code: container.containerCode })
      .from(container)
      .where(eq(container.projectId, proj.id));

    for (const c of all) {
      const held = parseDecimal(await balance(c.id));
      const { contributions } = await traceBackward(proj.id, c.id);
      const attributed = contributions.reduce((a, x) => a + x.quantity, 0n);

      /* Allow a gram of rounding drift per hop through the apportionment. */
      const drift = held > attributed ? held - attributed : attributed - held;
      assert.ok(
        drift <= 20n,
        `${c.code}: holds ${formatDecimal(held)} kg but lineage attributes ${formatDecimal(attributed)} kg`,
      );
    }
  });

  /* ---------------- cleanup ---------------- */
  /*
   * Teardown must bypass the append-only guards — which is the point of them, and is
   * asserted above.
   *
   * `session_replication_role = replica` suppresses triggers for THIS SESSION only.
   * `ALTER TABLE ... DISABLE TRIGGER` would take the guards off the whole database,
   * so a concurrently running suite would see its append-only assertions pass when
   * they should fail. That is not hypothetical: it produced exactly one spurious
   * failure before this was changed.
   */
  await db.execute(sql`SET session_replication_role = replica`);

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}::uuid`);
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
  await db.execute(sql`DELETE FROM refrigerant WHERE id IN (${gasA.id}::uuid, ${gasB.id}::uuid)`);
  await db.execute(sql`DELETE FROM "user" WHERE id = ${opUser.id}`);
  await db.execute(sql`DELETE FROM organisation WHERE id = ${org.id}::uuid`);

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
