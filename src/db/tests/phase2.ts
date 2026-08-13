import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  attestation,
  collectionPoint,
  container,
  equipment,
  evidenceFile,
  organisation,
  project,
  projectConfig,
  recoveryEvent,
  refrigerant,
  reportingPeriod,
  technician,
  user as userTable,
} from "../schema";
import type { ProjectAccess } from "@/lib/auth/session";
import {
  acceptRecovery,
  createRecovery,
  rejectRecovery,
  submitRecovery,
} from "@/server/recovery";
import { postMaterialEvent } from "@/server/ledger";
import { formatDecimal, parseDecimal } from "@/lib/decimal";

/**
 * Phase 2 exit criteria.
 *
 * Exercises the real services against the real database — no mocks. The point of the
 * phase is "a technician can complete an end-to-end recovery and a project manager can
 * review it", so the tests drive exactly that path and then attack its edges.
 *
 * Run with:  pnpm test:phase2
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

async function balance(containerId: string): Promise<string> {
  const r = await db.execute(sql`SELECT container_balance(${containerId}::uuid) AS b`);
  return String((r.rows[0] as { b: string }).b);
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 2 — collection & recovery\n" + "=".repeat(44));

  /* ---------------- fixtures ---------------- */
  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P2 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const mkUser = async (name: string) => {
    const [u] = await db
      .insert(userTable)
      .values({ id: randomUUID(), name, email: `p2-${randomUUID().slice(0, 8)}@example.com` })
      .returning();
    return u;
  };

  const techUser = await mkUser("Test Technician");
  const pmUser = await mkUser("Test Manager");

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P2-${suffix}`,
      projectName: "Phase 2 test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  await db.insert(projectConfig).values({ projectId: proj.id });

  await db.insert(reportingPeriod).values({
    projectId: proj.id,
    periodStart: "2026-01-01",
    periodEnd: "2026-12-31",
    status: "open",
  });

  const techAccess: ProjectAccess = {
    user: { id: techUser.id, name: techUser.name, email: techUser.email, organisationId: org.id, status: "active" },
    projectId: proj.id,
    role: "technician",
  };
  const pmAccess: ProjectAccess = {
    user: { id: pmUser.id, name: pmUser.name, email: pmUser.email, organisationId: org.id, status: "active" },
    projectId: proj.id,
    role: "project_manager",
  };
  const verifierAccess: ProjectAccess = { ...pmAccess, role: "verifier" };

  const [gas] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R134a-${suffix}`,
      refrigerantName: "Test gas",
      category: "hfc",
      gwp: "1430",
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "Test site", siteReference: `S-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ-${suffix}`,
      equipmentType: "Split AC",
      nameplateRefrigerantId: gas.id,
      nameplateCharge: "6.000",
    })
    .returning();

  const mkContainer = async (code: string, capacity = 50) => {
    const [c] = await db
      .insert(container)
      .values({
        projectId: proj.id,
        containerCode: code,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: "recovery_cylinder",
        tareWeight: "12.200",
        maximumCapacity: capacity.toFixed(3),
      })
      .returning();
    return c;
  };

  const [activeTech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "Ahmed Test",
      technicianReference: `TEC-${suffix}`,
      licenceExpiry: "2030-01-01",
      status: "active",
    })
    .returning();

  const [suspendedTech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "Omar Suspended",
      technicianReference: `TEC-S-${suffix}`,
      licenceExpiry: "2030-01-01",
      status: "suspended",
    })
    .returning();

  const [expiredTech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "Rajesh Expired",
      technicianReference: `TEC-E-${suffix}`,
      licenceExpiry: "2026-01-31",
      status: "active",
    })
    .returning();

  const RECOVERED_AT = new Date("2026-06-15T09:30:00+04:00");

  const baseInput = (containerId: string, technicianId = activeTech.id) => ({
    projectId: proj.id,
    equipmentId: asset.id,
    collectionPointId: site.id,
    technicianId,
    refrigerantId: gas.id,
    quantityRecovered: "5.200",
    destinationContainerId: containerId,
    activity: "decommissioning" as const,
    reuseConfirmation: true,
    recoveryCompletedAt: RECOVERED_AT,
    latitude: "25.197200",
    longitude: "55.274400",
  });

  /** Satisfies the project's configured evidence requirements. */
  const attachEvidence = async (recoveryId: string) => {
    for (const documentType of ["equipment_photo", "nameplate_photo"] as const) {
      await db.insert(evidenceFile).values({
        projectId: proj.id,
        entityType: "recovery_event",
        entityId: recoveryId,
        documentType,
        filename: `${documentType}.jpg`,
        storageKey: `test/${randomUUID()}`,
        mimeType: "image/jpeg",
        fileSize: 1024,
        checksumSha256: "a".repeat(64),
      });
    }
    await db.insert(attestation).values({
      recoveryEventId: recoveryId,
      attestationType: "technician_declaration",
      attestationVersion: "1.0",
      declarationTextVersion: "2026-01",
      signedByName: "Ahmed Test",
      signedAt: RECOVERED_AT,
    });
  };

  /* ================= Happy path ================= */
  section("End-to-end recovery");

  const c1 = await mkContainer("P2-C1");
  let acceptedRecoveryId = "";

  await test("a technician can create a recovery in draft", async () => {
    const rec = await createRecovery(techAccess, baseInput(c1.id));
    assert.equal(rec.status, "draft");
    assert.match(rec.recoveryReference, /^R-\d{4}$/);
    assert.equal(rec.quantityRecovered, "5.200");
    acceptedRecoveryId = rec.id;
  });

  await test("a draft recovery has not touched the ledger", async () => {
    assert.equal(Number(await balance(c1.id)), 0, "a claim is not inventory");
  });

  await test("submitting requires the configured evidence", async () => {
    await expectRejected(
      () => submitRecovery(techAccess, acceptedRecoveryId),
      /missing required evidence/,
    );
  });

  await test("with evidence attached, the technician can submit", async () => {
    await attachEvidence(acceptedRecoveryId);
    const rec = await submitRecovery(techAccess, acceptedRecoveryId);
    assert.equal(rec.status, "submitted");
  });

  await test("a technician cannot accept their own recovery", async () => {
    await expectRejected(
      () => acceptRecovery(techAccess, acceptedRecoveryId),
      /does not hold "recovery\.review"/,
    );
  });

  await test("a project manager accepts it and the mass enters the ledger", async () => {
    const rec = await acceptRecovery(pmAccess, acceptedRecoveryId);
    assert.equal(rec.status, "accepted");
    assert.ok(rec.materialEventId, "acceptance must link the posted ledger event");
    assert.equal(Number(await balance(c1.id)), 5.2);
  });

  await test("the ledger line names its originating recovery", async () => {
    const r = await db.execute(sql`
      SELECT m.recovery_event_id, m.source_container_id, m.quantity
      FROM material_movement m
      JOIN material_event e ON e.id = m.event_id
      WHERE e.project_id = ${proj.id}::uuid AND e.event_type = 'recovery_input'
    `);
    assert.equal(r.rows.length, 1);
    const line = r.rows[0] as Record<string, unknown>;
    assert.equal(line.recovery_event_id, acceptedRecoveryId);
    assert.equal(line.source_container_id, null, "recovery input has no source container");
    assert.equal(String(line.quantity), "5.200");
  });

  await test("accepting twice is refused", async () => {
    await expectRejected(
      () => acceptRecovery(pmAccess, acceptedRecoveryId),
      /already been posted|cannot be accepted/,
    );
  });

  await test("project conservation holds after acceptance", async () => {
    const r = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(Number((r.rows[0] as { unaccounted: string }).unaccounted), 0);
  });

  /* ================= Rejection path ================= */
  section("Review and rejection");

  await test("rejection demands a substantive reason", async () => {
    const rec = await createRecovery(techAccess, baseInput(c1.id));
    await attachEvidence(rec.id);
    await submitRecovery(techAccess, rec.id);

    await expectRejected(() => rejectRecovery(pmAccess, rec.id, "no"), /substantive reason/);

    const rejected = await rejectRecovery(
      pmAccess,
      rec.id,
      "Nameplate photograph is illegible; please recapture at the site.",
    );
    assert.equal(rejected.status, "rejected");
  });

  await test("a rejected recovery adds nothing to the container", async () => {
    assert.equal(Number(await balance(c1.id)), 5.2, "only the accepted recovery counts");
  });

  await test("a rejected recovery can be resubmitted", async () => {
    const [rec] = await db
      .select()
      .from(recoveryEvent)
      .where(eq(recoveryEvent.status, "rejected"))
      .limit(1);
    const resubmitted = await submitRecovery(techAccess, rec.id);
    assert.equal(resubmitted.status, "submitted");
  });

  /* ================= Guards ================= */
  section("Validation guards");

  await test("a suspended technician cannot record a recovery", async () => {
    await expectRejected(
      () => createRecovery(techAccess, baseInput(c1.id, suspendedTech.id)),
      /suspended and cannot submit/,
    );
  });

  await test("a licence expired before the recovery date is refused", async () => {
    await expectRejected(
      () => createRecovery(techAccess, baseInput(c1.id, expiredTech.id)),
      /certification expired/,
    );
  });

  await test("a licence expiring after the recovery date is accepted", async () => {
    const [stillValid] = await db
      .insert(technician)
      .values({
        organisationId: org.id,
        fullName: "Valid At The Time",
        technicianReference: `TEC-V-${suffix}`,
        /* Expires after RECOVERED_AT but before "today" in real terms — the check
           must use the recovery date, not the wall clock (REQ-13). */
        licenceExpiry: "2026-07-01",
        status: "active",
      })
      .returning();

    const rec = await createRecovery(techAccess, baseInput(c1.id, stillValid.id));
    assert.equal(rec.status, "draft");
  });

  await test("a container from another project is refused", async () => {
    const [otherProj] = await db
      .insert(project)
      .values({
        projectCode: `P2-OTHER-${suffix}`,
        projectName: "Other",
        proponentOrganisationId: org.id,
        methodology: "Test",
        methodologyVersion: "1.0",
        country: "AE",
        status: "active",
      })
      .returning();

    const [foreign] = await db
      .insert(container)
      .values({
        projectId: otherProj.id,
        containerCode: "FOREIGN-1",
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: "recovery_cylinder",
        tareWeight: "12.200",
        maximumCapacity: "50.000",
      })
      .returning();

    await expectRejected(
      () => createRecovery(techAccess, baseInput(foreign.id)),
      /belongs to a different project/,
    );
  });

  await test("a closed container cannot receive refrigerant", async () => {
    const closed = await mkContainer("P2-CLOSED");
    await db.update(container).set({ status: "closed" }).where(eq(container.id, closed.id));
    await expectRejected(
      () => createRecovery(techAccess, baseInput(closed.id)),
      /closed and cannot receive/,
    );
  });

  await test("zero quantity is refused", async () => {
    await expectRejected(
      () => createRecovery(techAccess, { ...baseInput(c1.id), quantityRecovered: "0" }),
      /greater than zero/,
    );
  });

  await test("a verifier cannot create a recovery", async () => {
    await expectRejected(
      () => createRecovery(verifierAccess, baseInput(c1.id)),
      /does not hold "recovery\.create"/,
    );
  });

  await test("access scoped to another project is refused", async () => {
    const wrongScope: ProjectAccess = { ...pmAccess, projectId: randomUUID() };
    await expectRejected(
      () => createRecovery(wrongScope, baseInput(c1.id)),
      /scoped to a different project/,
    );
  });

  /* ================= Capacity & concurrency ================= */
  section("Capacity and concurrency");

  await test("a recovery exceeding container capacity is refused at posting", async () => {
    const small = await mkContainer("P2-SMALL", 6);
    const rec = await createRecovery(techAccess, {
      ...baseInput(small.id),
      quantityRecovered: "9.000",
    });
    await attachEvidence(rec.id);
    await submitRecovery(techAccess, rec.id);

    await expectRejected(() => acceptRecovery(pmAccess, rec.id), /exceeding its .* capacity/);
    assert.equal(Number(await balance(small.id)), 0, "nothing may be written on rejection");
  });

  await test("a transfer cannot remove more than the source holds", async () => {
    const dest = await mkContainer("P2-DEST");
    await expectRejected(
      () =>
        postMaterialEvent({
          access: pmAccess,
          eventType: "transfer",
          occurredAt: new Date("2026-06-20T10:00:00+04:00"),
          lines: [
            {
              sourceContainerId: c1.id,
              destinationContainerId: dest.id,
              quantity: "999.000",
            },
          ],
        }),
      /cannot remove/,
    );
  });

  await test("concurrent transfers cannot overdraw a cylinder", async () => {
    const source = await mkContainer("P2-RACE-SRC");
    const a = await mkContainer("P2-RACE-A");
    const b = await mkContainer("P2-RACE-B");

    /* Fill the source with exactly 10 kg. */
    await postMaterialEvent({
      access: pmAccess,
      eventType: "adjustment",
      occurredAt: new Date("2026-06-21T08:00:00+04:00"),
      lines: [{ destinationContainerId: source.id, quantity: "10.000" }],
    });

    const draw = (to: string) =>
      postMaterialEvent({
        access: pmAccess,
        eventType: "transfer",
        occurredAt: new Date("2026-06-21T09:00:00+04:00"),
        lines: [{ sourceContainerId: source.id, destinationContainerId: to, quantity: "7.000" }],
      });

    // 7 + 7 > 10, so exactly one must win. Asserting "at most one" would also
    // pass if both failed, which would hide a livelock in the retry loop.
    const results = await Promise.allSettled([draw(a.id), draw(b.id)]);
    const succeeded = results.filter((r) => r.status === "fulfilled").length;

    assert.equal(
      succeeded,
      1,
      `expected exactly one of two concurrent transfers to commit, got ${succeeded}` +
        (succeeded === 0
          ? " — both were refused, so the retry path is losing valid work"
          : " — the cylinder was overdrawn"),
    );

    const remaining = parseDecimal(await balance(source.id));
    assert.equal(
      formatDecimal(remaining),
      "3.000",
      "10 kg less one 7 kg withdrawal",
    );
    assert.ok(remaining >= 0n, "source balance must never go negative");
  });

  /* ================= Audit ================= */
  section("Audit trail");

  await test("every workflow step left an audit record", async () => {
    const r = await db.execute(sql`
      SELECT action, count(*)::int AS n
      FROM audit_event
      WHERE project_id = ${proj.id}::uuid
      GROUP BY action ORDER BY action
    `);
    const actions = new Map(
      (r.rows as { action: string; n: number }[]).map((x) => [x.action, x.n]),
    );

    for (const action of [
      "recovery.create",
      "recovery.submit",
      "recovery.accept",
      "recovery.reject",
      "movement.post",
    ]) {
      assert.ok((actions.get(action) ?? 0) > 0, `no audit row for "${action}"`);
    }
  });

  await test("the acceptance audit row records the transition", async () => {
    const r = await db.execute(sql`
      SELECT previous_value, new_value FROM audit_event
      WHERE project_id = ${proj.id}::uuid AND action = 'recovery.accept'
      LIMIT 1
    `);
    const row = r.rows[0] as { previous_value: unknown; new_value: unknown };
    assert.deepEqual(row.previous_value, { status: "submitted" });
    assert.equal((row.new_value as { status: string }).status, "accepted");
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

  const projects = sql`SELECT id FROM project WHERE project_code LIKE ${`P2-%${suffix}`} OR project_code = ${`P2-${suffix}`}`;
  await db.execute(sql`DELETE FROM audit_event WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id IN (${projects}))`);
  await db.execute(sql`DELETE FROM material_event WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM attestation WHERE recovery_event_id IN (SELECT id FROM recovery_event WHERE project_id IN (${projects}))`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM recovery_event WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM container WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM equipment WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM collection_point WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM reference_sequence WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM project_config WHERE project_id IN (${projects})`);
  await db.execute(sql`DELETE FROM project WHERE id IN (${projects})`);
  await db.execute(sql`DELETE FROM technician WHERE organisation_id = ${org.id}`);
  await db.execute(sql`DELETE FROM refrigerant WHERE id = ${gas.id}`);
  await db.execute(sql`DELETE FROM "user" WHERE id IN (${techUser.id}, ${pmUser.id})`);
  await db.execute(sql`DELETE FROM organisation WHERE id = ${org.id}`);

  await db.execute(sql`SET session_replication_role = DEFAULT`);

  console.log("\n" + "=".repeat(44));
  console.log(`${passed} passed, ${failed} failed\n`);

  await closeDb();
  if (failed > 0) process.exit(1);
}

main().catch(async (error) => {
  console.error("\nTest run crashed:\n", error);
  await closeDb();
  process.exit(1);
});
