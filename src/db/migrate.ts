import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { closeDb, db } from "./index";

/**
 * Runs Drizzle's generated migrations, then applies the hand-written guard SQL in
 * `drizzle/guards/`.
 *
 * The guards exist because Drizzle cannot express triggers, EXCLUDE constraints or
 * functions. They are the difference between "the application tries not to mutate the
 * ledger" and "the database refuses to let it" — which is what an auditor cares about.
 * Each guard file is idempotent so re-running is safe.
 */
async function main() {
  console.log("\nApplying schema migrations…");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("  ✓ schema up to date");

  const guardDir = path.join(process.cwd(), "drizzle", "guards");
  const files = (await readdir(guardDir)).filter((f) => f.endsWith(".sql")).sort();

  console.log("\nApplying integrity guards…");
  for (const file of files) {
    const statement = await readFile(path.join(guardDir, file), "utf8");
    await db.execute(sql.raw(statement));
    console.log(`  ✓ ${file}`);
  }

  console.log("\nDone.\n");
  await closeDb();
}

main().catch(async (error) => {
  console.error("\nMigration failed:\n", error);
  await closeDb();
  process.exit(1);
});
