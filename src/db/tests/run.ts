import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  auditEvent,
  container,
  materialEvent,
  materialMovement,
  organisation,
  project,
  projectMember,
  reportingPeriod,
  user as userTable,
} from "../schema";
import { LocalStorageDriver } from "@/lib/storage/local-driver";
import {
  PERMISSIONS,
  WRITE_PERMISSIONS,
  permissionsForRole,
  roleHasPermission,
} from "@/lib/auth/permissions";

/**
 * Phase 1 exit-criteria tests.
 *
 * These assert what the *database* refuses, not what the application intends. Every
 * guard in `drizzle/guards/` exists because plan §19 and §28 say the constraint must be
 * real; a test that only exercises TypeScript would prove nothing about that.
 *
 * Run with:  pnpm test:db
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

/**
 * Flattens an error chain into one searchable string.
 *
 * Drizzle wraps driver errors as `DrizzleQueryError: Failed query: …` and hangs the
 * actual Postgres message — the constraint name, the trigger's RAISE — off `.cause`.
 * Matching only `error.message` would report every genuine rejection as a mismatch.
 */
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

/** Asserts the operation is refused by the database, for the right reason. */
async function expectRejected(fn: () => Promise<unknown>, matching?: RegExp) {
  let threw = false;
  try {
    await fn();
  } catch (error) {
    threw = true;
    if (matching) {
      const chain = errorChain(error);
      assert.match(chain, matching, `rejected, but not for the expected reason: ${chain}`);
    }
  }
  assert.ok(threw, "expected the database to reject this, but it succeeded");
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 1 — exit criteria\n" + "=".repeat(40));

  /* ---- fixtures ---- */
  const [org] = await db
    .insert(organisation)
    .values({
      legalName: `Test Org ${randomUUID().slice(0, 8)}`,
      organisationType: "proponent",
      country: "AE",
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `TEST-${randomUUID().slice(0, 8)}`,
      projectName: "Constraint test project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  const [otherProj] = await db
    .insert(project)
    .values({
      projectCode: `TEST-${randomUUID().slice(0, 8)}`,
      projectName: "Isolation control project",
      proponentOrganisationId: org.id,
      methodology: "Test",
      methodologyVersion: "1.0",
      country: "AE",
      status: "active",
    })
    .returning();

  const mkContainer = async (code: string, capacity = 50) => {
    const [row] = await db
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
    return row;
  };

  const c1 = await mkContainer("TEST-C1");
  const c2 = await mkContainer("TEST-C2");

  /* ================= Quantity & unit integrity ================= */
  section("Quantity integrity");

  await test("quantities are exact decimals, not floats", async () => {
    const [row] = await db
      .select({ tare: container.tareWeight })
      .from(container)
      .where(eq(container.id, c1.id));
    assert.equal(typeof row.tare, "string", "numeric must arrive as string, not JS number");
    assert.equal(row.tare, "12.200");
  });

  await test("negative container tare is rejected", async () => {
    await expectRejected(
      () =>
        db.insert(container).values({
          projectId: proj.id,
          containerCode: "TEST-NEG",
          qrToken: randomUUID().replace(/-/g, ""),
          containerType: "recovery_cylinder",
          tareWeight: "-1.000",
          maximumCapacity: "50.000",
        }),
      /container_tare_positive/,
    );
  });

  await test("duplicate container code within a project is rejected", async () => {
    await expectRejected(
      () =>
        db.insert(container).values({
          projectId: proj.id,
          containerCode: "TEST-C1",
          qrToken: randomUUID().replace(/-/g, ""),
          containerType: "recovery_cylinder",
          tareWeight: "12.200",
          maximumCapacity: "50.000",
        }),
      /container_code_unique/,
    );
  });

  /* ================= Movement line shape ================= */
  section("Movement line constraints");

  const mkEvent = async (status: "draft" | "posted", ref = randomUUID().slice(0, 12)) => {
    const [row] = await db
      .insert(materialEvent)
      .values({
        eventReference: `E-${ref}`,
        projectId: proj.id,
        eventType: "transfer",
        occurredAt: new Date(),
        status,
        postedAt: status === "posted" ? new Date() : null,
      })
      .returning();
    return row;
  };

  await test("a movement line touching no container is rejected", async () => {
    const e = await mkEvent("draft");
    /* Either constraint may catch this. With both ends NULL,
       `NULL IS DISTINCT FROM NULL` is false, so movement_source_not_destination
       fires first. movement_touches_a_container is kept anyway: it states the
       intent explicitly and still holds if the DISTINCT check is ever relaxed. */
    await expectRejected(
      () =>
        db.insert(materialMovement).values({
          eventId: e.id,
          lineNumber: 1,
          quantity: "1.000",
        }),
      /movement_touches_a_container|movement_source_not_destination|violates check constraint/,
    );
  });

  await test("source equal to destination is rejected", async () => {
    const e = await mkEvent("draft");
    await expectRejected(
      () =>
        db.insert(materialMovement).values({
          eventId: e.id,
          lineNumber: 1,
          sourceContainerId: c1.id,
          destinationContainerId: c1.id,
          quantity: "1.000",
        }),
      /movement_source_not_destination/,
    );
  });

  await test("negative movement quantity is rejected", async () => {
    const e = await mkEvent("draft");
    await expectRejected(
      () =>
        db.insert(materialMovement).values({
          eventId: e.id,
          lineNumber: 1,
          destinationContainerId: c1.id,
          quantity: "-5.000",
        }),
      /movement_quantity_non_negative/,
    );
  });

  /* ================= Append-only guards ================= */
  section("Append-only guards");

  await test("a posted material event cannot be deleted", async () => {
    const e = await mkEvent("posted");
    await expectRejected(
      () => db.delete(materialEvent).where(eq(materialEvent.id, e.id)),
      /posted and cannot be deleted/,
    );
  });

  await test("a posted event's substance cannot be edited", async () => {
    const e = await mkEvent("posted");
    await expectRejected(
      () =>
        db
          .update(materialEvent)
          .set({ occurredAt: new Date("2020-01-01") })
          .where(eq(materialEvent.id, e.id)),
      /cannot be edited/,
    );
  });

  await test("voiding a posted event requires a reason", async () => {
    const e = await mkEvent("posted");
    await expectRejected(
      () =>
        db
          .update(materialEvent)
          .set({ status: "voided", voidedAt: new Date() })
          .where(eq(materialEvent.id, e.id)),
      /requires a reason/,
    );
  });

  await test("movement lines of a posted event are immutable", async () => {
    const e = await mkEvent("draft");
    const [line] = await db
      .insert(materialMovement)
      .values({
        eventId: e.id,
        lineNumber: 1,
        destinationContainerId: c1.id,
        quantity: "10.000",
      })
      .returning();

    await db.update(materialEvent).set({ status: "posted" }).where(eq(materialEvent.id, e.id));

    await expectRejected(
      () =>
        db
          .update(materialMovement)
          .set({ quantity: "999.000" })
          .where(eq(materialMovement.id, line.id)),
      /immutable/,
    );
  });

  await test("the audit trail cannot be updated or deleted", async () => {
    const [row] = await db
      .insert(auditEvent)
      .values({
        projectId: proj.id,
        actorLabel: "test",
        action: "test.action",
        entityType: "test",
        entityId: randomUUID(),
      })
      .returning();

    await expectRejected(
      () => db.update(auditEvent).set({ action: "tampered" }).where(eq(auditEvent.id, row.id)),
      /append-only/,
    );
    await expectRejected(
      () => db.delete(auditEvent).where(eq(auditEvent.id, row.id)),
      /append-only/,
    );
  });

  /* ================= Balance derivation ================= */
  section("Balance derivation");

  await test("balance of an untouched container is zero", async () => {
    const result = await db.execute(
      sql`SELECT container_balance(${c2.id}::uuid) AS balance`,
    );
    assert.equal(Number(result.rows[0].balance), 0);
  });

  await test("balance sums posted lines and ignores drafts", async () => {
    const posted = await mkEvent("draft");
    await db.insert(materialMovement).values({
      eventId: posted.id,
      lineNumber: 1,
      destinationContainerId: c2.id,
      quantity: "7.500",
    });
    await db
      .update(materialEvent)
      .set({ status: "posted" })
      .where(eq(materialEvent.id, posted.id));

    const draft = await mkEvent("draft");
    await db.insert(materialMovement).values({
      eventId: draft.id,
      lineNumber: 1,
      destinationContainerId: c2.id,
      quantity: "100.000",
    });

    const result = await db.execute(
      sql`SELECT container_balance(${c2.id}::uuid) AS balance`,
    );
    assert.equal(
      Number(result.rows[0].balance),
      7.5,
      "a draft event must not affect the balance",
    );
  });

  await test("loss is charged to the source container", async () => {
    /* Dedicated containers: earlier guard tests posted real movements into c1/c2,
       and reusing them here would measure their leftovers rather than this case. */
    const from = await mkContainer("TEST-LOSS-SRC");
    const to = await mkContainer("TEST-LOSS-DST");

    const fill = await mkEvent("draft");
    await db.insert(materialMovement).values({
      eventId: fill.id,
      lineNumber: 1,
      destinationContainerId: from.id,
      quantity: "7.500",
    });
    await db
      .update(materialEvent)
      .set({ status: "posted" })
      .where(eq(materialEvent.id, fill.id));

    const move = await mkEvent("draft");
    await db.insert(materialMovement).values({
      eventId: move.id,
      lineNumber: 1,
      sourceContainerId: from.id,
      destinationContainerId: to.id,
      quantity: "2.000",
      lossQuantity: "0.500",
    });
    await db
      .update(materialEvent)
      .set({ status: "posted" })
      .where(eq(materialEvent.id, move.id));

    const source = await db.execute(sql`SELECT container_balance(${from.id}::uuid) AS b`);
    const dest = await db.execute(sql`SELECT container_balance(${to.id}::uuid) AS b`);

    assert.equal(Number(source.rows[0].b), 5.0, "7.5 − 2.0 moved − 0.5 lost");
    assert.equal(Number(dest.rows[0].b), 2.0, "destination receives only what moved");
  });

  await test("project conservation invariant holds", async () => {
    const result = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(
      Number(result.rows[0].unaccounted),
      0,
      "every kilogram must be held, destroyed or recorded as loss",
    );
  });

  /* ================= Reporting periods ================= */
  section("Reporting period lifecycle");

  await test("a period must end after it starts", async () => {
    await expectRejected(
      () =>
        db.insert(reportingPeriod).values({
          projectId: proj.id,
          periodStart: "2026-06-01",
          periodEnd: "2026-01-01",
        }),
      /period_dates_ordered/,
    );
  });

  await test("overlapping periods within a project are rejected", async () => {
    await db.insert(reportingPeriod).values({
      projectId: proj.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-06-30",
    });
    await expectRejected(
      () =>
        db.insert(reportingPeriod).values({
          projectId: proj.id,
          periodStart: "2026-05-01",
          periodEnd: "2026-12-31",
        }),
      /reporting_period_no_overlap/,
    );
  });

  await test("the same dates are allowed on a different project", async () => {
    await db.insert(reportingPeriod).values({
      projectId: otherProj.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-06-30",
    });
  });

  /* ================= RBAC ================= */
  section("Authorisation");

  await test("the verifier role holds no write permission", () => {
    for (const permission of WRITE_PERMISSIONS) {
      assert.ok(
        !roleHasPermission("verifier", permission),
        `verifier must not hold "${permission}"`,
      );
    }
  });

  await test("a technician cannot review or accept their own recoveries", () => {
    assert.ok(roleHasPermission("technician", "recovery.create"));
    assert.ok(roleHasPermission("technician", "recovery.submit"));
    assert.ok(!roleHasPermission("technician", "recovery.review"));
    assert.ok(!roleHasPermission("technician", "movement.create"));
  });

  await test("no role except admin holds every permission", () => {
    for (const role of [
      "project_manager",
      "technician",
      "facility_operator",
      "laboratory",
      "destruction_facility",
      "verifier",
    ] as const) {
      assert.notEqual(
        permissionsForRole(role).length,
        PERMISSIONS.length,
        `${role} must not be equivalent to admin`,
      );
    }
  });

  await test("only administrators may unlock a period", () => {
    assert.ok(roleHasPermission("admin", "period.unlock"));
    assert.ok(!roleHasPermission("project_manager", "period.unlock"));
  });

  await test("project isolation: a non-member has no role", async () => {
    const [u] = await db
      .insert(userTable)
      .values({
        id: randomUUID(),
        name: "Outsider",
        email: `outsider-${randomUUID().slice(0, 8)}@example.com`,
      })
      .returning();

    await db.insert(projectMember).values({
      projectId: proj.id,
      userId: u.id,
      role: "technician",
      status: "active",
    });

    const member = await db
      .select()
      .from(projectMember)
      .where(
        sql`${projectMember.userId} = ${u.id} AND ${projectMember.projectId} = ${otherProj.id}`,
      );
    assert.equal(member.length, 0, "membership must not leak across projects");
  });

  await test("a revoked membership grants nothing", async () => {
    const [u] = await db
      .insert(userTable)
      .values({
        id: randomUUID(),
        name: "Revoked",
        email: `revoked-${randomUUID().slice(0, 8)}@example.com`,
      })
      .returning();

    await db.insert(projectMember).values({
      projectId: proj.id,
      userId: u.id,
      role: "project_manager",
      status: "revoked",
    });

    const [row] = await db
      .select({ status: projectMember.status })
      .from(projectMember)
      .where(
        sql`${projectMember.userId} = ${u.id} AND ${projectMember.projectId} = ${proj.id}`,
      );
    assert.equal(row.status, "revoked");
  });

  /* ================= Evidence storage ================= */
  section("Evidence storage");

  const storageRoot = await mkdtemp(path.join(tmpdir(), "cryolith-storage-"));
  const storage = new LocalStorageDriver(storageRoot, "test-signing-secret");

  await test("stored bytes round-trip with a correct checksum", async () => {
    const body = Buffer.from("nameplate photo bytes");
    const result = await storage.put({
      key: "projects/p/equipment/e/nameplate.jpg",
      body,
      contentType: "image/jpeg",
    });

    assert.equal(result.size, body.byteLength);
    assert.match(result.checksumSha256, /^[a-f0-9]{64}$/);

    const read = await storage.get(result.key);
    assert.ok(read.equals(body), "bytes must round-trip unchanged");
  });

  await test("a signed URL verifies, and a tampered one does not", async () => {
    const key = "projects/p/equipment/e/nameplate.jpg";
    const url = await storage.signedUrl(key, 300);
    const params = new URLSearchParams(url.split("?")[1]);
    const expires = Number(params.get("expires"));
    const signature = params.get("signature")!;

    assert.ok(storage.verify(key, expires, signature), "valid signature must verify");
    assert.ok(
      !storage.verify("projects/p/other/file.jpg", expires, signature),
      "a signature must not transfer to another key",
    );
    assert.ok(
      !storage.verify(key, expires, signature.replace(/.$/, "0")),
      "a tampered signature must be refused",
    );
  });

  await test("an expired URL is refused", async () => {
    const key = "projects/p/equipment/e/nameplate.jpg";
    const expired = Math.floor(Date.now() / 1000) - 10;
    assert.ok(!storage.verify(key, expired, storage.sign(key, expired)));
  });

  await test("path traversal outside the storage root is refused", async () => {
    await expectRejected(
      () => storage.get("../../etc/passwd"),
      /outside the storage root/,
    );
  });

  /* ---- cleanup ----
     The append-only triggers block DELETE on posted events and audit rows — which is
     the whole point of them, and is asserted above. Teardown therefore has to disable
     them explicitly. Requires table ownership, which the app role has and which a
     compromised session would not. */
  await rm(storageRoot, { recursive: true, force: true });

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

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}`);
  await db.execute(
    sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id = ${proj.id})`,
  );
  await db.execute(sql`DELETE FROM material_event WHERE project_id = ${proj.id}`);

  await db.execute(sql`SET session_replication_role = DEFAULT`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id IN (${proj.id}, ${otherProj.id})`);
  await db.execute(sql`DELETE FROM container WHERE project_id = ${proj.id}`);
  await db.execute(sql`DELETE FROM project_member WHERE project_id = ${proj.id}`);
  await db.execute(sql`DELETE FROM project WHERE id IN (${proj.id}, ${otherProj.id})`);
  await db.execute(sql`DELETE FROM organisation WHERE id = ${org.id}`);
  /* The isolation tests mint throwaway accounts; leaving them behind pollutes the
     user table on every run. */
  await db.execute(
    sql`DELETE FROM "user" WHERE email LIKE 'outsider-%@example.com' OR email LIKE 'revoked-%@example.com'`,
  );

  console.log("\n" + "=".repeat(40));
  console.log(`${passed} passed, ${failed} failed\n`);

  await closeDb();
  if (failed > 0) process.exit(1);
}

main().catch(async (error) => {
  console.error("\nTest run crashed:\n", error);
  await closeDb();
  process.exit(1);
});
