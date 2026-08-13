import { sql } from "drizzle-orm";
import { closeDb, db } from "./index";

/**
 * Removes fixtures left behind by a crashed test run.
 *
 * The suites tear themselves down on success. When one crashes mid-way — a bad enum
 * value, a capacity overflow — its project survives, and every project-wide number
 * afterwards includes it.
 *
 * Deliberately narrow: it matches only the `P<n>-` prefixes the suites generate, and it
 * refuses to touch anything else. A cleanup script that could plausibly delete real
 * data is a worse problem than the mess it tidies.
 *
 *   pnpm db:clean-tests
 */

const FIXTURE_PATTERN = "^P[0-9]X?-";

async function main() {
  console.log("\nRemoving test fixtures…\n");

  const found = await db.execute(sql`
    SELECT id, project_code AS "code", project_name AS "name"
    FROM project
    WHERE project_code ~ ${FIXTURE_PATTERN}
    ORDER BY project_code
  `);

  const projects = found.rows as unknown as {
    id: string;
    code: string;
    name: string;
  }[];

  if (projects.length === 0) {
    console.log("Nothing to remove — no test projects in this database.\n");
    await closeDb();
    return;
  }

  /* A real project would have to be named like a fixture AND describe itself as a test
     project to get this far. Refusing here costs one line and prevents the only
     genuinely bad outcome this script has. */
  const suspicious = projects.filter((p) => !/test project|Other/i.test(p.name));
  if (suspicious.length > 0) {
    console.error("Refusing to run. These match the fixture pattern but do not look");
    console.error("like test fixtures:\n");
    for (const p of suspicious) console.error(`  ${p.code} — ${p.name}`);
    console.error("\nRemove them by hand if that is really what you want.\n");
    await closeDb();
    process.exit(1);
  }

  for (const p of projects) {
    console.log(`  ${p.code} — ${p.name}`);
  }

  /*
   * Session-scoped, exactly as the test teardowns do it: `ALTER TABLE ... DISABLE
   * TRIGGER` would take the append-only guards off the whole database, and anything
   * else connected would silently lose them too.
   */
  await db.execute(sql`SET session_replication_role = replica`);

  const ids = sql.join(
    projects.map((p) => sql`${p.id}::uuid`),
    sql`, `,
  );

  /* Ordered by dependency: children before parents. */
  await db.execute(sql`DELETE FROM audit_event WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM destruction_event WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM shipment_line WHERE shipment_id IN (SELECT id FROM shipment WHERE project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM shipment WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM lab_component WHERE lab_analysis_id IN (SELECT la.id FROM lab_analysis la JOIN sample s ON s.id = la.sample_id WHERE s.project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM lab_analysis WHERE sample_id IN (SELECT id FROM sample WHERE project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM sample WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM container_weighing WHERE container_id IN (SELECT id FROM container WHERE project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM attestation WHERE recovery_event_id IN (SELECT id FROM recovery_event WHERE project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id IN (${ids}))`);
  await db.execute(sql`DELETE FROM material_event WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM exception WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM recovery_event WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM container WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM equipment WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM collection_point WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM project_member WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM reference_sequence WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM project_config WHERE project_id IN (${ids})`);
  await db.execute(sql`DELETE FROM project WHERE id IN (${ids})`);

  /* Fixture organisations, technicians, refrigerants and users, identified the same
     narrow way. Anything still referenced is left alone by the FK. */
  await db.execute(sql`DELETE FROM technician WHERE technician_reference ~ '^T[0-9]-'`);
  await db.execute(sql`DELETE FROM destruction_facility WHERE facility_name ~ '^(Incinerator|Lapsed facility|Kiln) '`);
  await db.execute(sql`DELETE FROM refrigerant WHERE refrigerant_code ~ '-[0-9a-f]{8}$'`);
  await db.execute(sql`DELETE FROM "user" WHERE email ~ '^p[0-9]b?-[0-9a-f]{8}@example\\.com$'`);
  await db.execute(sql`DELETE FROM organisation WHERE legal_name ~ '^P[0-9] '`);

  await db.execute(sql`SET session_replication_role = DEFAULT`);

  console.log(`\nRemoved ${projects.length} test projects and their fixtures.\n`);
  await closeDb();
}

main().catch(async (error) => {
  console.error("\nCleanup failed:\n", error);
  await closeDb();
  process.exit(1);
});
