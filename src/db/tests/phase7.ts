import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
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
import { postMaterialEvent } from "@/server/ledger";
import { postTransfer } from "@/server/movements";
import {
  acceptAnalysis,
  advanceSample,
  createSample,
  submitAnalysis,
} from "@/server/sampling";
import { createDestruction, recordDestroyed } from "@/server/destruction";
import { buildVerificationPackage, renderReport, REPORTS } from "@/server/reports";
import { custodyChain, listCustodyChains } from "@/server/queries/custody";
import { createTarGz, toCsv } from "@/lib/tar";

/**
 * Phase 7 — reports & the verifier experience.
 *
 * Exit criterion (workflow map W10): a reviewer with no database access verifies a
 * destruction batch through the UI and the exported package.
 *
 * The two hard parts:
 *   - tracing a batch whose containers are already empty;
 *   - a package that verifies its own evidence rather than restating the checksums it
 *     was given.
 *
 * Run with:  pnpm test:phase7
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

async function expectRejected(fn: () => Promise<unknown>, matching: RegExp) {
  let threw = false;
  try {
    await fn();
  } catch (error) {
    threw = true;
    assert.match((error as Error).message, matching);
  }
  assert.ok(threw, "expected this to be rejected, but it succeeded");
}

/* -------------------------------------------------------------------------- */
/* An in-memory storage driver, so the package build has real bytes to hash    */
/* without touching the filesystem.                                           */
/* -------------------------------------------------------------------------- */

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

/** Reads a tar.gz back into { name → bytes } so the archive can be inspected. */
function readTarGz(archive: Buffer): Map<string, Buffer> {
  const tar = gunzipSync(archive);
  const files = new Map<string, Buffer>();

  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;

    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const size = parseInt(
      header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim(),
      8,
    );

    offset += 512;
    files.set(prefix ? `${prefix}/${name}` : name, tar.subarray(offset, offset + size));
    offset += Math.ceil(size / 512) * 512;
  }

  return files;
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 7 — reports & verifier experience\n" + "=".repeat(48));

  const storage = new MemoryStorage();
  __setStorageForTests(storage);

  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P7 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [destOrg] = await db
    .insert(organisation)
    .values({
      legalName: `P7 Destruction ${suffix}`,
      organisationType: "destruction_facility",
      country: "AE",
    })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Project Manager",
      email: `p7-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P7-${suffix}`,
      projectName: "Phase 7 test project",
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

  const labAccess: ProjectAccess = { ...pmAccess, role: "laboratory" };
  const verifierAccess: ProjectAccess = { ...pmAccess, role: "verifier" };
  const technicianAccess: ProjectAccess = { ...pmAccess, role: "technician" };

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
    .values({ projectId: proj.id, name: "P7 site", siteReference: `S7-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ7-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "500.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P7 Technician",
      technicianReference: `T7-${suffix}`,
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
        containerCode: `P7-${suffix}-${containerSeq}`,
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

  /** Uploads a real object and records it, so the package has bytes to re-hash. */
  const attach = async (
    entityType: string,
    entityId: string,
    documentType: "equipment_photo" | "lab_report" | "destruction_certificate",
    body: string,
  ) => {
    const key = `p7/${randomUUID()}`;
    const written = await storage.put({
      key,
      body: Buffer.from(body, "utf8"),
      contentType: "text/plain",
    });

    const [row] = await db
      .insert(evidenceFile)
      .values({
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
      })
      .returning();

    return row;
  };

  /* ---------------- A complete chain: two recoveries → tank → destroyed ---- */
  const c1 = await mkContainer(500);
  const c2 = await mkContainer(500);
  const tank = await mkContainer(500);

  const r1 = await recoverInto(c1.id, "40.000", "2026-02-01T09:00:00Z");
  const r2 = await recoverInto(c2.id, "60.000", "2026-02-02T09:00:00Z");

  await attach("recovery_event", r1.id, "equipment_photo", "photo of the chiller");
  await attach("recovery_event", r2.id, "equipment_photo", "photo of the other chiller");

  await postTransfer({
    access: pmAccess,
    projectId: proj.id,
    occurredAt: new Date("2026-03-01T09:00:00Z"),
    sources: [
      { containerId: c1.id, quantity: "40.000" },
      { containerId: c2.id, quantity: "60.000" },
    ],
    destinationContainerId: tank.id,
    receivedQuantity: "100.000",
  });

  const sample = await createSample(pmAccess, {
    projectId: proj.id,
    sourceContainerId: tank.id,
    sampleQuantity: "0.000",
    sampledAt: new Date("2026-03-05T09:00:00Z"),
    sealReference: `SEAL-${suffix}`,
  });
  await advanceSample(pmAccess, sample.id, "collected");
  await advanceSample(pmAccess, sample.id, "in_transit");
  await advanceSample(pmAccess, sample.id, "at_lab");

  const analysis = await submitAnalysis(labAccess, {
    sampleId: sample.id,
    components: [{ speciesCode: gasA.refrigerantCode, concentrationPercent: "100.000" }],
  });
  await attach("lab_analysis", analysis.id, "lab_report", "chromatogram");
  await acceptAnalysis(pmAccess, analysis.id);

  const batch = await createDestruction(pmAccess, {
    projectId: proj.id,
    destructionFacilityId: facility.id,
    labAnalysisId: analysis.id,
    destructionDate: new Date("2026-04-01T09:00:00Z"),
    batchReference: `BATCH-${suffix}`,
    containerIds: [tank.id],
  });

  await recordDestroyed(pmAccess, batch.id, {
    destroyedQuantity: batch.eligibleQuantity,
    certificateReference: `CERT-${suffix}`,
  });
  await attach("destruction_event", batch.id, "destruction_certificate", "certificate");

  /* ================= Verifier path ================= */
  section("W10 · The verifier walks back from a destroyed batch");

  await test("an emptied container still traces to its recoveries", async () => {
    const [row] = await db.execute(
      sql`SELECT container_balance(${tank.id}::uuid) AS b`,
    ).then((r) => r.rows as { b: string }[]);

    assert.equal(Number(row.b), 0, "the tank was emptied into the destruction unit");

    const chain = await custodyChain(proj.id, batch.destructionReference);
    assert.ok(chain, "the chain could not be built");
    assert.equal(chain.containers.length, 1);
    assert.equal(
      chain.totalRecoveries,
      2,
      "both recoveries must be reachable even though the container now holds nothing",
    );
  });

  await test("the chain accounts for every kilogram fed", async () => {
    const chain = await custodyChain(proj.id, batch.destructionReference);
    assert.ok(chain);
    assert.equal(chain.feed, 100);
    assert.equal(chain.attributed, 100);
    assert.ok(chain.complete, "the chain must fully explain the batch");
  });

  await test("attribution is proportional to what each recovery contributed", async () => {
    const chain = await custodyChain(proj.id, batch.destructionReference);
    const recoveries = chain!.containers[0].recoveries;

    const byReference = new Map(
      recoveries.map((r) => [r.reference, Number(r.attributedQuantity)]),
    );
    assert.equal(byReference.get(r1.reference), 40);
    assert.equal(byReference.get(r2.reference), 60);
  });

  await test("evidence and attestation status travel with each recovery", async () => {
    const chain = await custodyChain(proj.id, batch.destructionReference);
    for (const recovery of chain!.containers[0].recoveries) {
      assert.equal(
        recovery.evidenceCount,
        1,
        `${recovery.reference} should carry its equipment photograph`,
      );
      assert.equal(
        recovery.hasAttestation,
        false,
        "no attestation was signed in this fixture, and the chain must say so",
      );
    }
  });

  await test("the batch appears in the verifier's list", async () => {
    const chains = await listCustodyChains(proj.id);
    const found = chains.find((c) => c.reference === batch.destructionReference);
    assert.ok(found);
    assert.equal(found.feed, 100);
  });

  /* ================= Exports ================= */
  section("Register exports");

  await test("every register renders as CSV", async () => {
    for (const key of Object.keys(REPORTS) as (keyof typeof REPORTS)[]) {
      const report = await renderReport(pmAccess, key);
      assert.ok(report.csv.length > 0, `${key} produced nothing`);

      const header = report.csv.split("\r\n")[0];
      assert.equal(
        header,
        REPORTS[key].columns.join(","),
        `${key} header does not match its declared columns`,
      );
    }
  });

  await test("the movement export contains the ledger lines", async () => {
    const report = await renderReport(pmAccess, "movements");
    assert.ok(report.rowCount >= 4, "two recoveries plus a two-line consolidation");
    assert.ok(report.csv.includes(c1.containerCode));
    assert.ok(report.csv.includes(tank.containerCode));
  });

  await test("a verifier may export; a technician may not", async () => {
    const report = await renderReport(verifierAccess, "recoveries");
    assert.ok(report.rowCount >= 2, "a verifier's whole job is reading this");

    await expectRejected(
      () => renderReport(technicianAccess, "recoveries"),
      /does not hold "report.export"/,
    );
  });

  await test("CSV quoting survives a value containing a comma and a quote", () => {
    const csv = toCsv(["a", "b"], [{ a: 'say "hello", please', b: "plain" }]);
    assert.equal(csv, 'a,b\r\n"say ""hello"", please",plain\r\n');
  });

  /* ================= Verification package ================= */
  section("REQ-79 · Verification package");

  await test("the archive is a readable tar.gz containing every register", async () => {
    const built = await buildVerificationPackage(pmAccess);
    const files = readTarGz(built.archive);

    assert.ok(files.has("manifest.json"), "no manifest");
    assert.ok(files.has("README.txt"), "no readme");

    for (const key of Object.keys(REPORTS)) {
      assert.ok(files.has(`data/${key}.csv`), `data/${key}.csv is missing`);
    }
  });

  await test("the manifest's checksums match the files in the archive", async () => {
    const built = await buildVerificationPackage(pmAccess);
    const files = readTarGz(built.archive);

    for (const report of built.manifest.reports) {
      const bytes = files.get(report.file);
      assert.ok(bytes, `${report.file} is in the manifest but not the archive`);
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        report.sha256,
        `${report.file} does not match its manifest checksum`,
      );
    }
  });

  await test("evidence is re-hashed, not copied from the row", async () => {
    const built = await buildVerificationPackage(pmAccess);

    assert.equal(built.manifest.evidence.total, 4);
    assert.equal(built.manifest.evidence.verified, 4);
    assert.equal(built.manifest.evidence.problems.length, 0);
    assert.ok(built.manifest.complete, "a clean project must produce a complete package");

    const files = readTarGz(built.archive);
    const evidenceFiles = [...files.keys()].filter((n) => n.startsWith("evidence/"));
    assert.equal(evidenceFiles.length, 4);
  });

  await test("a tampered object is reported, not silently shipped", async () => {
    const [row] = await db
      .select({ key: evidenceFile.storageKey })
      .from(evidenceFile)
      .where(eq(evidenceFile.projectId, proj.id))
      .limit(1);

    const original = await storage.get(row.key);
    storage.objects.set(row.key, Buffer.from("this is not the file that was attested"));

    const built = await buildVerificationPackage(pmAccess);
    assert.equal(built.manifest.evidence.problems.length, 1);
    assert.equal(built.manifest.evidence.problems[0].state, "checksum_mismatch");
    assert.equal(built.manifest.complete, false);
    assert.match(readTarGz(built.archive).get("README.txt")!.toString(), /INCOMPLETE/);

    storage.objects.set(row.key, original);
  });

  await test("a missing object is reported too", async () => {
    const [row] = await db
      .select({ key: evidenceFile.storageKey })
      .from(evidenceFile)
      .where(eq(evidenceFile.projectId, proj.id))
      .limit(1);

    const original = await storage.get(row.key);
    storage.objects.delete(row.key);

    const built = await buildVerificationPackage(pmAccess);
    assert.equal(built.manifest.evidence.problems[0].state, "missing");
    assert.equal(built.manifest.complete, false);

    storage.objects.set(row.key, original);
  });

  await test("a technician cannot build a package", async () => {
    await expectRejected(
      () => buildVerificationPackage(technicianAccess),
      /does not hold "report.export"/,
    );
  });

  await test("the tar writer refuses a path it cannot represent", () => {
    assert.throws(
      () => createTarGz([{ name: "x".repeat(300), content: "y" }]),
      /too long for a ustar archive/,
    );
  });

  /* ================= Exit criteria ================= */
  section("Phase 7 exit criteria");

  await test("a reviewer can verify the batch from the package alone", async () => {
    const built = await buildVerificationPackage(pmAccess);
    const files = readTarGz(built.archive);

    /* 1. The destruction register names the batch and its figures. */
    const destruction = files.get("data/destruction.csv")!.toString();
    assert.ok(destruction.includes(batch.destructionReference));
    assert.ok(destruction.includes(`CERT-${suffix}`));

    /* 2. The movement ledger explains where the feed came from. */
    const movements = files.get("data/movements.csv")!.toString();
    assert.ok(movements.includes(r1.reference), "the recovery is traceable in the ledger");
    assert.ok(movements.includes("destruction_feed"), "the feed line is present");

    /* 3. Conservation is stated, and holds. */
    assert.equal(built.manifest.massBalance.unaccounted, "0.000");
    assert.ok(built.manifest.massBalance.reconciles);

    /* 4. Every evidence file can be re-hashed against the index. */
    const evidenceCsv = files.get("data/evidence.csv")!.toString();
    for (const name of [...files.keys()].filter((n) => n.startsWith("evidence/"))) {
      const digest = createHash("sha256").update(files.get(name)!).digest("hex");
      assert.ok(
        evidenceCsv.includes(digest),
        `${name} has no matching checksum in the evidence index`,
      );
    }
  });

  await test("the README tells a reviewer how to check the numbers themselves", async () => {
    const built = await buildVerificationPackage(pmAccess);
    const readme = readTarGz(built.archive).get("README.txt")!.toString();

    assert.match(readme, /HOW TO CHECK THIS PACKAGE/);
    assert.match(readme, /SHA-256/);
    assert.match(readme, /COMPLETE/);
    assert.ok(readme.includes(proj.projectCode));
  });

  /* ---------------- cleanup ---------------- */
  /* Session-scoped, for the reason documented in phase3.ts. */
  __setStorageForTests(undefined);
  await db.execute(sql`SET session_replication_role = replica`);

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM destruction_facility WHERE id = ${facility.id}::uuid`);
  await db.execute(sql`DELETE FROM lab_component WHERE lab_analysis_id IN (SELECT la.id FROM lab_analysis la JOIN sample s ON s.id = la.sample_id WHERE s.project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM lab_analysis WHERE sample_id IN (SELECT id FROM sample WHERE project_id = ${proj.id}::uuid)`);
  await db.execute(sql`DELETE FROM sample WHERE project_id = ${proj.id}::uuid`);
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
  await db.execute(sql`DELETE FROM refrigerant WHERE id = ${gasA.id}::uuid`);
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
