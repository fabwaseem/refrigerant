import { sql } from "drizzle-orm";
import { closeDb, db } from "./index";

/**
 * Empties every table, keeping the schema.
 *
 * The ledger is append-only by design, so there is no supported way to "undo" a
 * partial dataset — a run that fails halfway leaves rows the posting rules will not
 * let you remove. This is the escape hatch for exactly that, and for nothing else.
 *
 * It is deliberately awkward to invoke. You must name the database you intend to
 * destroy:
 *
 *   CONFIRM_RESET=<database name> pnpm db:reset
 *
 * Typing the name is the whole safety mechanism. A `--force` flag is muscle memory
 * within a week; a name has to be read off the connection string you are actually
 * pointed at, which is the fact people get wrong when they wipe the wrong database.
 */

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("\nDATABASE_URL is not set.\n");
    process.exit(1);
  }

  let target: string;
  let host: string;
  try {
    const parsed = new URL(url);
    target = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    host = parsed.hostname;
  } catch {
    console.error("\nDATABASE_URL could not be parsed.\n");
    process.exit(1);
  }

  const confirmation = process.env.CONFIRM_RESET?.trim();

  if (confirmation !== target) {
    console.error("\nThis deletes every row in every table. It cannot be undone.\n");
    console.error(`  database:  ${target}`);
    console.error(`  host:      ${host}\n`);
    console.error(
      confirmation
        ? `CONFIRM_RESET is "${confirmation}", which does not match "${target}".\n`
        : "Confirm by naming the database you mean to empty:\n",
    );
    console.error(`  CONFIRM_RESET=${target} pnpm db:reset\n`);
    process.exit(1);
  }

  /* Report before destroying, so an unexpected number is a chance to stop. */
  const counts = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM project)         AS "projects",
      (SELECT count(*)::int FROM recovery_event)  AS "recoveries",
      (SELECT count(*)::int FROM material_event)  AS "events",
      (SELECT count(*)::int FROM evidence_file)   AS "evidence",
      (SELECT count(*)::int FROM audit_event)     AS "audit"
  `);

  const row = counts.rows[0] as Record<string, number>;
  console.log(`\nEmptying "${target}" on ${host}\n`);
  for (const [label, value] of Object.entries(row)) {
    console.log(`  ${label.padEnd(12)} ${value}`);
  }

  /*
   * Session-scoped, exactly as the test teardowns do it. `ALTER TABLE ... DISABLE
   * TRIGGER` would strip the append-only guards from the whole database, and anything
   * else connected would lose them too.
   */
  await db.execute(sql`SET session_replication_role = replica`);

  /* Every application table, children first. Better Auth's tables are included:
     leaving orphaned sessions behind would let a stale cookie resolve to a user row
     that no longer exists. */
  const tables = [
    "audit_event",
    "evidence_file",
    "exception",
    "destruction_event",
    "shipment_line",
    "shipment",
    "lab_component",
    "lab_analysis",
    "sample",
    "container_weighing",
    "attestation",
    "material_movement",
    "material_event",
    "recovery_event",
    "container",
    "equipment",
    "collection_point",
    "technician",
    "reference_sequence",
    "project_member",
    "reporting_period",
    "project_config",
    "project",
    "destruction_facility",
    "refrigerant",
    "organisation",
    "verification",
    "session",
    "account",
    "user",
  ];

  console.log("");
  for (const table of tables) {
    try {
      await db.execute(sql.raw(`TRUNCATE TABLE "${table}" CASCADE`));
      console.log(`  ✓ ${table}`);
    } catch (error) {
      /* A table that does not exist in this schema version is not a failure — say so
         and carry on rather than aborting a half-finished reset. */
      console.log(`  · ${table} skipped (${(error as Error).message.split("\n")[0]})`);
    }
  }

  await db.execute(sql`SET session_replication_role = DEFAULT`);

  console.log("\nDone. The schema and its guards are untouched.");
  console.log("Run `pnpm db:seed` to recreate master data.\n");

  await closeDb();
}

main().catch(async (error) => {
  console.error("\nReset failed:\n", error);
  await closeDb();
  process.exit(1);
});
