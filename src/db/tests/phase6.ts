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
  projectMember,
  refrigerant,
  reportingPeriod,
  technician,
  user as userTable,
} from "../schema";
import type { ProjectAccess } from "@/lib/auth/session";
import { postMaterialEvent } from "@/server/ledger";
import { postTransfer } from "@/server/movements";
import { assignException, raiseException, resolveException } from "@/server/exceptions";
import {
  periodMovement,
  periodReadiness,
  projectMassBalance,
} from "@/server/mass-balance";
import { lockPeriod, openPeriod, submitPeriodForReview, unlockPeriod } from "@/server/period";
import { getExceptionByReference, listExceptions, listPeriods } from "@/server/queries/periods";

/**
 * Phase 6 — mass balance & exceptions.
 *
 * The two things this phase must get right:
 *
 *   - §4.1 conservation is an identity, not a tolerance. `unaccounted` is zero or
 *     there is a bug.
 *   - REQ-78: a period cannot lock while anything blocking is unresolved, and the
 *     refusal has to say what is in the way.
 *
 * Run with:  pnpm test:phase6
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
  console.log("\nPhase 6 — mass balance & exceptions\n" + "=".repeat(48));

  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P6 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Project Manager",
      email: `p6-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [assignee] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Facility Lead",
      email: `p6b-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P6-${suffix}`,
      projectName: "Phase 6 test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  await db.insert(projectConfig).values({ projectId: proj.id });

  await db.insert(projectMember).values([
    { projectId: proj.id, userId: opUser.id, role: "project_manager", status: "active" },
    { projectId: proj.id, userId: assignee.id, role: "facility_operator", status: "active" },
  ]);

  const pmAccess: ProjectAccess = {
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

  const facilityAccess: ProjectAccess = {
    ...pmAccess,
    user: { ...pmAccess.user, id: assignee.id, name: assignee.name },
    role: "facility_operator",
  };

  const verifierAccess: ProjectAccess = { ...pmAccess, role: "verifier" };

  const [gasA] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R32-${suffix}`,
      refrigerantName: "Gas A",
      category: "hfc",
      gwp: "675.00",
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "P6 site", siteReference: `S6-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ6-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "500.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P6 Technician",
      technicianReference: `T6-${suffix}`,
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
        containerCode: `P6-${suffix}-${containerSeq}`,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: capacity > 100 ? "aggregation_tank" : "recovery_cylinder",
        tareWeight: "12.000",
        maximumCapacity: capacity.toFixed(3),
      })
      .returning();
    return c;
  };

  const recoverInto = async (containerId: string, quantity: string, at: string) => {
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
        ${gasA.id}::uuid, ${quantity}, ${containerId}::uuid, 'decommissioning',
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
          refrigerantId: gasA.id,
          recoveryEventId: recoveryId,
        },
      ],
    });

    await db.execute(sql`
      UPDATE recovery_event SET material_event_id = ${event.id}::uuid WHERE id = ${recoveryId}::uuid
    `);
    return { reference, id: recoveryId };
  };

  /* ================= Conservation ================= */
  section("§4.1 · Conservation is an identity, not a tolerance");

  const [period] = await db
    .insert(reportingPeriod)
    .values({
      projectId: proj.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-06-30",
      status: "open",
    })
    .returning();

  const c1 = await mkContainer(500);
  const c2 = await mkContainer(500);

  await test("an empty project reconciles trivially", async () => {
    const statement = await projectMassBalance(proj.id);
    assert.equal(statement.recovered, "0.000");
    assert.equal(statement.unaccounted, "0.000");
    assert.ok(statement.reconciles);
  });

  await test("recovered mass appears as held", async () => {
    await recoverInto(c1.id, "40.000", "2026-02-01T09:00:00Z");
    await recoverInto(c2.id, "60.000", "2026-02-02T09:00:00Z");

    const statement = await projectMassBalance(proj.id);
    assert.equal(statement.recovered, "100.000");
    assert.equal(statement.held, "100.000");
    assert.equal(statement.unaccounted, "0.000");
  });

  await test("a recorded loss moves mass to the right-hand side, not out of it", async () => {
    /* 0.2 kg is inside the 0.3 kg transfer tolerance, so it posts silently as loss. */
    await postTransfer({
      access: pmAccess,
      projectId: proj.id,
      occurredAt: new Date("2026-03-01T09:00:00Z"),
      sources: [{ containerId: c1.id, quantity: "10.000" }],
      destinationContainerId: c2.id,
      receivedQuantity: "9.800",
    });

    const statement = await projectMassBalance(proj.id);
    assert.equal(statement.recovered, "100.000");
    assert.equal(statement.held, "99.800");
    assert.equal(statement.losses, "0.200");
    assert.equal(
      statement.unaccounted,
      "0.000",
      "a physical loss is accounted for; it must not appear as unaccounted",
    );
  });

  await test("the as-of statement ignores later movements", async () => {
    const before = await projectMassBalance(proj.id, new Date("2026-02-15T00:00:00Z"));
    assert.equal(before.recovered, "100.000");
    assert.equal(before.losses, "0.000", "the March transfer had not happened yet");
    assert.equal(before.held, "100.000");
    assert.ok(before.reconciles);
  });

  await test("the period statement opens where the ledger stood, not from a stored figure", async () => {
    const movement = await periodMovement(proj.id, "2026-01-01", "2026-06-30");
    assert.equal(movement.opening, "0.000");
    assert.equal(movement.recovered, "100.000");
    assert.equal(movement.losses, "0.200");
    assert.equal(movement.closing, "99.800");
    assert.ok(movement.reconciles, "opening + inflows − outflows must equal closing");
  });

  await test("a later period opens on the previous period's closing balance", async () => {
    const second = await openPeriod(pmAccess, {
      projectId: proj.id,
      periodStart: "2026-07-01",
      periodEnd: "2026-12-31",
    });

    const movement = await periodMovement(proj.id, second.periodStart, second.periodEnd);
    assert.equal(
      movement.opening,
      "99.800",
      "the opening balance is the closing balance of what came before",
    );
    assert.equal(movement.recovered, "0.000");
    assert.ok(movement.reconciles);
  });

  /* ================= Exceptions ================= */
  section("W9 · Exception resolution");

  const raised = await raiseException(db, {
    projectId: proj.id,
    exceptionType: "Transfer discrepancy",
    severity: "material",
    entityType: "container",
    entityId: c1.id,
    entityLabel: `Container ${c1.containerCode}`,
    description: "Test discrepancy for the resolution workflow.",
    detail: { Expected: "10.000 kg", Measured: "9.000 kg" },
    actor: { id: null, label: "System" },
  });

  await test("the queue puts the worst severity first", async () => {
    await raiseException(db, {
      projectId: proj.id,
      exceptionType: "Minor note",
      severity: "warning",
      entityType: "container",
      entityId: c2.id,
      entityLabel: `Container ${c2.containerCode}`,
      description: "A warning that must sort below the material one.",
      actor: { id: null, label: "System" },
    });

    const rows = await listExceptions(proj.id);
    assert.ok(rows.length >= 2);
    assert.equal(rows[0].severity, "material");
    assert.equal(rows[0].blocksPeriodLock, true);
    assert.equal(
      rows.find((r) => r.severity === "warning")?.blocksPeriodLock,
      false,
      "a warning is recorded but does not refuse a lock",
    );
  });

  await test("the detail view resolves the affected entity to a link", async () => {
    const detail = await getExceptionByReference(proj.id, raised.exceptionReference);
    assert.ok(detail, "exception not found by reference");
    assert.equal(detail.href, `/dashboard/containers/${c1.containerCode}`);
    assert.equal(detail.detail?.Expected, "10.000 kg");
  });

  await test("assignment puts it on someone's desk without closing it", async () => {
    const assigned = await assignException(pmAccess, raised.id, assignee.id);
    assert.equal(assigned.assignedTo, assignee.id);
    assert.equal(assigned.status, "assigned");
    assert.equal(assigned.resolvedAt, null);
  });

  await test("a verifier cannot resolve anything", async () => {
    await expectRejected(
      () =>
        resolveException(verifierAccess, raised.id, {
          resolutionType: "approved_loss",
          note: "This should never be permitted for a read-only role.",
        }),
      /does not hold "exception.resolve"/,
    );
  });

  await test("a facility user may only accept with justification", async () => {
    await expectRejected(
      () =>
        resolveException(facilityAccess, raised.id, {
          resolutionType: "corrected_source_record",
          note: "Correcting the source record is a project-manager decision.",
        }),
      /may only close an exception as/i,
    );
  });

  await test("resolution demands a substantive reason", async () => {
    await expectRejected(
      () =>
        resolveException(pmAccess, raised.id, {
          resolutionType: "approved_loss",
          note: "fine",
        }),
      /substantive reason/i,
    );
  });

  /* A second project, so "belongs to a different project" is a real boundary rather
     than a fabricated id. Torn down with everything else — the append-only guard
     refuses a DELETE on audit_event until the teardown suppresses triggers. */
  const [otherProj] = await db
    .insert(project)
    .values({
      projectCode: `P6X-${suffix}`,
      projectName: "Other project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  await test("an exception from another project cannot be closed", async () => {
    const foreign = await raiseException(db, {
      projectId: otherProj.id,
      exceptionType: "Foreign",
      severity: "warning",
      entityType: "container",
      entityLabel: "Elsewhere",
      description: "Belongs to a project the caller has no access to.",
      actor: { id: null, label: "System" },
    });

    await expectRejected(
      () =>
        resolveException(pmAccess, foreign.id, {
          resolutionType: "approved_loss",
          note: "Attempting to close an exception across a project boundary.",
        }),
      /belongs to a different project/i,
    );
  });

  /* ================= Period lock ================= */
  section("REQ-78 · A period cannot lock over an unresolved blocker");

  await test("readiness reports the material exception as a blocker", async () => {
    const readiness = await periodReadiness(proj.id);
    const discrepancies = readiness.checks.find(
      (c) => c.label === "Material discrepancies",
    );

    assert.ok(discrepancies);
    assert.equal(discrepancies.state, "fail");
    assert.equal(discrepancies.blocking, true);
    assert.ok(readiness.blockers >= 1);
  });

  await test("conservation passes even while a discrepancy is open", async () => {
    const readiness = await periodReadiness(proj.id);
    const conservation = readiness.checks.find((c) => c.label === "Conservation identity");

    assert.equal(
      conservation?.state,
      "pass",
      "an operational discrepancy is not a broken identity — they are different failures",
    );
  });

  await test("the lock is refused and says what is in the way", async () => {
    await submitPeriodForReview(pmAccess, period.id);

    let blockers: string[] = [];
    try {
      await lockPeriod(pmAccess, period.id);
      assert.fail("the lock should have been refused");
    } catch (error) {
      blockers = (error as { blockers?: string[] }).blockers ?? [];
      assert.match((error as Error).message, /cannot be locked while/i);
    }

    assert.ok(
      blockers.some((b) => b.startsWith("Material discrepancies")),
      `the refusal must name the blocking check, got: ${blockers.join(" / ")}`,
    );
  });

  await test("resolving the blocker clears the way", async () => {
    const resolved = await resolveException(pmAccess, raised.id, {
      resolutionType: "approved_loss",
      note: "Re-weighed on a calibrated scale; the difference is an approved handling loss.",
    });

    assert.equal(resolved.status, "resolved");
    assert.equal(resolved.resolutionType, "approved_loss");

    const readiness = await periodReadiness(proj.id);
    const discrepancies = readiness.checks.find(
      (c) => c.label === "Material discrepancies",
    );
    assert.equal(discrepancies?.state, "pass");
  });

  await test("a resolved exception cannot be resolved twice", async () => {
    await expectRejected(
      () =>
        resolveException(pmAccess, raised.id, {
          resolutionType: "approved_loss",
          note: "A second closure would overwrite the first resolution note.",
        }),
      /already resolved/i,
    );
  });

  await test("the period locks once every blocking check passes", async () => {
    const readiness = await periodReadiness(proj.id);
    assert.equal(
      readiness.blockers,
      0,
      `expected no blockers, got: ${readiness.checks
        .filter((c) => c.blocking && c.state === "fail")
        .map((c) => c.label)
        .join(", ")}`,
    );

    const locked = await lockPeriod(pmAccess, period.id);
    assert.equal(locked.status, "locked");
    assert.ok(locked.lockedAt);
    assert.equal(locked.lockedBy, opUser.id);
  });

  await test("the ledger refuses material dated inside a locked period", async () => {
    await expectRejected(
      () => recoverInto(c1.id, "5.000", "2026-04-01T09:00:00Z"),
      /period is locked|Reporting period is locked/i,
    );
  });

  await test("a project manager cannot unlock; that is an admin decision", async () => {
    await expectRejected(
      () => unlockPeriod(pmAccess, period.id, "Attempting to reopen a settled period."),
      /does not hold "period.unlock"/,
    );
  });

  await test("an admin unlock demands a reason and returns it to review", async () => {
    const adminAccess: ProjectAccess = { ...pmAccess, role: "admin" };

    await expectRejected(
      () => unlockPeriod(adminAccess, period.id, "oops"),
      /substantive reason/i,
    );

    const reopened = await unlockPeriod(
      adminAccess,
      period.id,
      "A back-dated correction was found after locking; reopening to restate.",
    );
    assert.equal(reopened.status, "under_review");
    assert.equal(reopened.lockedAt, null);
  });

  /* ================= Read models ================= */
  section("Read models behind the mass-balance screens");

  await test("each period carries its own movement statement", async () => {
    const rows = await listPeriods(proj.id);
    assert.equal(rows.length, 2, "both periods must be listed");

    const first = rows.find((r) => r.periodStart === "2026-01-01");
    const second = rows.find((r) => r.periodStart === "2026-07-01");

    assert.equal(first?.recovered, 100);
    assert.equal(first?.closing, 99.8);
    assert.equal(second?.opening, 99.8, "the second period opens where the first closed");
    assert.ok(first?.reconciles && second?.reconciles);
  });

  /* ================= Exit criteria ================= */
  section("Phase 6 exit criteria");

  await test("REQ-75 · the conservation identity holds exactly", async () => {
    const statement = await projectMassBalance(proj.id);
    assert.equal(statement.unaccounted, "0.000");

    const rows = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(
      Number((rows.rows[0] as { unaccounted: string }).unaccounted),
      0,
      "the SQL function and the application statement must agree",
    );
  });

  await test("every readiness check is derived, not asserted", async () => {
    const readiness = await periodReadiness(proj.id);
    assert.ok(readiness.checks.length >= 7);

    for (const check of readiness.checks) {
      assert.ok(check.detail.length > 0, `${check.label} has no detail`);
      assert.ok(check.href.startsWith("/dashboard"), `${check.label} has no destination`);
    }
  });

  await test("no exception is closed without a recorded reason", async () => {
    const rows = await db
      .select({
        reference: exception.exceptionReference,
        status: exception.status,
        note: exception.resolutionNote,
        type: exception.resolutionType,
      })
      .from(exception)
      .where(eq(exception.projectId, proj.id));

    for (const row of rows.filter((r) => r.status === "resolved")) {
      assert.ok(row.note && row.note.length >= 10, `${row.reference} has no reason`);
      assert.ok(row.type, `${row.reference} has no resolution type`);
    }
  });

  /* ---------------- cleanup ---------------- */
  /* Session-scoped, for the reason documented in phase3.ts. */
  await db.execute(sql`SET session_replication_role = replica`);

  for (const id of [proj.id, otherProj.id]) {
    await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${id}::uuid`);
    await db.execute(sql`DELETE FROM exception WHERE project_id = ${id}::uuid`);
    await db.execute(sql`DELETE FROM reference_sequence WHERE project_id = ${id}::uuid`);
  }
  await db.execute(sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM material_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM recovery_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM container WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM equipment WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM collection_point WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM project_member WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM project_config WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM project WHERE id IN (${proj.id}::uuid, ${otherProj.id}::uuid)`);
  await db.execute(sql`DELETE FROM technician WHERE organisation_id = ${org.id}::uuid`);
  await db.execute(sql`DELETE FROM refrigerant WHERE id = ${gasA.id}::uuid`);
  await db.execute(sql`DELETE FROM "user" WHERE id IN (${opUser.id}, ${assignee.id})`);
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
