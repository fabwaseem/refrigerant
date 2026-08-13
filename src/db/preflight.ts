import { sql } from "drizzle-orm";
import { closeDb, db } from "./index";

/**
 * Pre-pilot security and integrity checks — plan §23 Phase 8.
 *
 * These are the things that are correct in the code and wrong in the environment.
 * Every one of them has been true of this project at some point during development,
 * which is exactly why they are a script rather than a paragraph in a README nobody
 * reads before going live.
 *
 *   pnpm preflight
 *
 * Exits non-zero if anything critical fails, so it can gate a deployment.
 */

type Result = {
  label: string;
  state: "pass" | "warn" | "fail";
  detail: string;
  remedy?: string;
};

const results: Result[] = [];

function record(result: Result) {
  results.push(result);
}

/* -------------------------------------------------------------------------- */

/**
 * The application must not connect as a superuser.
 *
 * A superuser can `ALTER TABLE ... DISABLE TRIGGER`, which turns the append-only audit
 * guarantee into a convention. Every other control in this system assumes that
 * guarantee holds.
 */
async function checkDatabaseRole() {
  const rows = await db.execute(sql`
    SELECT current_user AS "user", usesuper AS "superuser", usecreatedb AS "createdb"
    FROM pg_user WHERE usename = current_user
  `);

  const row = rows.rows[0] as
    | { user: string; superuser: boolean; createdb: boolean }
    | undefined;

  if (!row) {
    record({
      label: "Database role",
      state: "warn",
      detail: "Could not determine the connected role.",
    });
    return;
  }

  record({
    label: "Database role",
    state: row.superuser ? "fail" : "pass",
    detail: row.superuser
      ? `Connected as "${row.user}", which is a SUPERUSER. It can disable the append-only triggers, so the audit trail is advisory rather than enforced.`
      : `Connected as "${row.user}" — not a superuser.`,
    remedy: row.superuser
      ? "Run scripts/setup-db.sql to create the non-superuser `cryolith` role and point DATABASE_URL at it."
      : undefined,
  });
}

/**
 * The guards are only guarantees while they are actually attached.
 *
 * Checked by the *events each trigger covers*, not by trigger name: one trigger can
 * cover `UPDATE OR DELETE`, and asserting a naming convention would report a healthy
 * database as broken. What matters is that both operations are refused.
 */
async function checkGuards() {
  const expected: [string, string[]][] = [
    ["audit_event", ["UPDATE", "DELETE"]],
    ["material_event", ["UPDATE", "DELETE"]],
    ["material_movement", ["UPDATE", "DELETE"]],
    ["destruction_event", ["UPDATE"]],
  ];

  const rows = await db.execute(sql`
    SELECT c.relname AS "table", t.tgname AS "trigger", t.tgenabled AS "enabled",
           t.tgtype AS "type"
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    WHERE NOT t.tgisinternal
  `);

  const triggers = rows.rows as unknown as {
    table: string;
    trigger: string;
    enabled: string;
    type: number;
  }[];

  /* pg_trigger.tgtype is a bitmask: 4 = INSERT, 8 = DELETE, 16 = UPDATE. */
  const covers = (type: number, event: string) =>
    event === "DELETE" ? (type & 8) !== 0 : event === "UPDATE" ? (type & 16) !== 0 : false;

  const problems: string[] = [];

  for (const [table, events] of expected) {
    for (const event of events) {
      const match = triggers.find(
        (t) => t.table === table && covers(t.type, event),
      );

      if (!match) problems.push(`${table}: nothing guards ${event}`);
      /* 'O' means enabled for origin — the normal state. 'D' is disabled. */
      else if (match.enabled === "D") {
        problems.push(`${table}.${match.trigger} is DISABLED`);
      }
    }
  }

  record({
    label: "Append-only guards",
    state: problems.length === 0 ? "pass" : "fail",
    detail:
      problems.length === 0
        ? "Every append-only table refuses UPDATE and DELETE at the database."
        : problems.join(" · "),
    remedy:
      problems.length > 0
        ? "Re-apply drizzle/guards/001_append_only.sql, and find out who disabled a trigger."
        : undefined,
  });
}

/**
 * Test suites clean up after themselves — unless they crash first.
 *
 * Leftover fixtures are harmless to the application but they distort every
 * project-wide number this script reports, so they are surfaced rather than ignored.
 */
async function checkLeftoverFixtures() {
  const rows = await db.execute(sql`
    SELECT project_code AS "code" FROM project
    WHERE project_code ~ '^P[0-9]X?-' OR project_code ~ '^P[0-9]-OTHER-'
    ORDER BY project_code
  `);

  const leftovers = (rows.rows as unknown as { code: string }[]).map((r) => r.code);

  record({
    label: "Test fixtures",
    state: leftovers.length === 0 ? "pass" : "warn",
    detail:
      leftovers.length === 0
        ? "No test projects remain in this database."
        : `${leftovers.length} left behind by crashed test runs: ${leftovers.join(", ")}`,
    remedy: leftovers.length > 0 ? "Run `pnpm db:clean-tests`." : undefined,
  });
}

/** The balance and lineage functions the whole product derives its numbers from. */
async function checkFunctions() {
  const expected = [
    "container_balance",
    "project_unaccounted_mass",
    "container_lineage_upstream",
    "next_reference",
  ];

  const rows = await db.execute(sql`
    SELECT proname AS "name" FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
  `);

  const present = new Set(
    (rows.rows as unknown as { name: string }[]).map((row) => row.name),
  );
  const missing = expected.filter((name) => !present.has(name));

  record({
    label: "Derivation functions",
    state: missing.length === 0 ? "pass" : "fail",
    detail:
      missing.length === 0
        ? `All ${expected.length} functions are present.`
        : `Missing: ${missing.join(", ")}`,
    remedy: missing.length > 0 ? "Re-apply drizzle/guards/002 and 003." : undefined,
  });
}

/**
 * Secret strength.
 *
 * Checked by entropy rather than length alone: a 32-character string of one repeated
 * character is long and worthless.
 */
function checkSecret(name: string, value: string | undefined, required: boolean) {
  if (!value) {
    record({
      label: name,
      state: required ? "fail" : "warn",
      detail: "Not set.",
      remedy: `Generate one with: openssl rand -base64 48`,
    });
    return;
  }

  const distinct = new Set(value).size;
  const weak = value.length < 32 || distinct < 12;

  record({
    label: name,
    state: weak ? "fail" : "pass",
    detail: weak
      ? `${value.length} characters, ${distinct} distinct — too weak for a signing key.`
      : `${value.length} characters, ${distinct} distinct.`,
    remedy: weak ? "Generate one with: openssl rand -base64 48" : undefined,
  });
}

/** A password embedded in a connection string, checked without printing it. */
function checkDatabasePassword() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    record({ label: "Database password", state: "fail", detail: "DATABASE_URL is not set." });
    return;
  }

  let password: string | null = null;
  try {
    password = decodeURIComponent(new URL(url).password) || null;
  } catch {
    record({
      label: "Database password",
      state: "warn",
      detail: "DATABASE_URL could not be parsed.",
    });
    return;
  }

  if (!password) {
    record({
      label: "Database password",
      state: "warn",
      detail: "No password in DATABASE_URL — relying on host-based authentication.",
    });
    return;
  }

  const distinct = new Set(password).size;
  const weak = password.length < 16 || distinct < 8;

  /* The password itself is never printed, here or anywhere. */
  record({
    label: "Database password",
    state: weak ? "fail" : "pass",
    detail: weak
      ? `${password.length} characters, ${distinct} distinct — too weak for a database that holds the ledger.`
      : `${password.length} characters, ${distinct} distinct.`,
    remedy: weak ? "Rotate it, and update DATABASE_URL." : undefined,
  });
}

/** Reporting periods must not overlap, and the EXCLUDE constraint must be there. */
async function checkPeriodConstraint() {
  const rows = await db.execute(sql`
    SELECT conname AS "name" FROM pg_constraint
    WHERE conname = 'reporting_period_no_overlap'
  `);

  record({
    label: "Period overlap constraint",
    state: rows.rows.length > 0 ? "pass" : "fail",
    detail:
      rows.rows.length > 0
        ? "reporting_period_no_overlap is attached."
        : "Missing — overlapping periods would double-count material.",
    remedy: rows.rows.length > 0 ? undefined : "Re-apply drizzle/guards/002.",
  });
}

/** Conservation, across every project on this database. */
async function checkConservation() {
  const rows = await db.execute(sql`
    SELECT p.project_code AS "code", project_unaccounted_mass(p.id) AS "unaccounted"
    FROM project p
  `);

  const projects = rows.rows as unknown as { code: string; unaccounted: string }[];
  const broken = projects.filter((p) => Number(p.unaccounted) !== 0);

  record({
    label: "Conservation identity",
    state: broken.length === 0 ? "pass" : "fail",
    detail:
      broken.length === 0
        ? `All ${projects.length} projects reconcile to zero.`
        : broken.map((p) => `${p.code}: ${p.unaccounted} kg unaccounted`).join(" · "),
    remedy:
      broken.length > 0
        ? "This is a software defect, not an operational discrepancy. Do not go live."
        : undefined,
  });
}

/** Nothing should hold a write permission it was never meant to have. */
async function checkVerifierRole() {
  const { permissionsForRole, WRITE_PERMISSIONS } = await import("@/lib/auth/permissions");
  const held = permissionsForRole("verifier");
  const writes = held.filter((p) => WRITE_PERMISSIONS.includes(p));

  record({
    label: "Verifier is read-only",
    state: writes.length === 0 ? "pass" : "fail",
    detail:
      writes.length === 0
        ? "The verifier role holds no write permission."
        : `Holds write permissions: ${writes.join(", ")}`,
    remedy: writes.length > 0 ? "Remove them from MATRIX in permissions.ts." : undefined,
  });
}

/** Evidence rows must resolve to objects that still exist. */
async function checkEvidenceStorage() {
  const rows = await db.execute(sql`
    SELECT count(*)::int AS "total" FROM evidence_file WHERE status = 'active'
  `);
  const total = Number((rows.rows[0] as { total: number }).total);

  if (total === 0) {
    record({
      label: "Evidence storage",
      state: "warn",
      detail: "No active evidence files to check.",
    });
    return;
  }

  const { getStorage } = await import("@/lib/storage");
  const storage = getStorage();

  const sample = await db.execute(sql`
    SELECT storage_key AS "key" FROM evidence_file
    WHERE status = 'active' ORDER BY random() LIMIT 25
  `);

  const missing: string[] = [];
  for (const row of sample.rows as unknown as { key: string }[]) {
    if (!(await storage.exists(row.key))) missing.push(row.key);
  }

  record({
    label: "Evidence storage",
    state: missing.length === 0 ? "pass" : "fail",
    detail:
      missing.length === 0
        ? `Sampled ${sample.rows.length} of ${total} objects; all present in ${storage.name} storage.`
        : `${missing.length} of ${sample.rows.length} sampled objects are missing.`,
    remedy:
      missing.length > 0
        ? "The verification package will report these as incomplete. Restore the objects or supersede the rows."
        : undefined,
  });
}

/* -------------------------------------------------------------------------- */

async function main() {
  console.log("\nPre-pilot checks\n" + "=".repeat(56));

  checkDatabasePassword();
  checkSecret("BETTER_AUTH_SECRET", process.env.BETTER_AUTH_SECRET, true);
  checkSecret("STORAGE_SIGNING_SECRET", process.env.STORAGE_SIGNING_SECRET, true);

  await checkDatabaseRole();
  await checkGuards();
  await checkFunctions();
  await checkLeftoverFixtures();
  await checkPeriodConstraint();
  await checkVerifierRole();
  await checkConservation();
  await checkEvidenceStorage();

  console.log("");
  for (const result of results) {
    const mark = result.state === "pass" ? "✓" : result.state === "warn" ? "·" : "✗";
    console.log(`  ${mark} ${result.label}`);
    console.log(`      ${result.detail}`);
    if (result.remedy) console.log(`      → ${result.remedy}`);
  }

  const failures = results.filter((r) => r.state === "fail");
  const warnings = results.filter((r) => r.state === "warn");

  console.log("\n" + "=".repeat(56));
  console.log(
    `${results.length - failures.length - warnings.length} passed, ` +
      `${warnings.length} warnings, ${failures.length} failed\n`,
  );

  if (failures.length > 0) {
    console.log("Do not run a pilot against this environment until the failures above");
    console.log("are resolved. Each one weakens a guarantee the rest of the system");
    console.log("assumes is already true.\n");
  }

  await closeDb();
  if (failures.length > 0) process.exit(1);
}

main().catch(async (error) => {
  console.error("\nPreflight crashed:\n", error);
  await closeDb();
  process.exit(1);
});
