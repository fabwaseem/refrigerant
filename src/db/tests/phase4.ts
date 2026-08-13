import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  collectionPoint,
  container,
  equipment,
  evidenceFile,
  labAnalysis,
  organisation,
  project,
  projectConfig,
  refrigerant,
  reportingPeriod,
  sample,
  technician,
  user as userTable,
} from "../schema";
import type { ProjectAccess } from "@/lib/auth/session";
import { postMaterialEvent } from "@/server/ledger";
import {
  acceptAnalysis,
  advanceSample,
  createSample,
  rejectAnalysis,
  submitAnalysis,
} from "@/server/sampling";
import {
  getSampleByReference,
  listSamples,
  countAnalysesAwaitingReview,
} from "@/server/queries/samples";
import { listContainers } from "@/server/queries/containers";

/**
 * Phase 4 — sampling & laboratory.
 *
 * Exit criterion (workflow map W7): an accepted composition ties unambiguously to the
 * physical material. That means three things have to hold together — the sample names
 * the exact container and seal, the mass it removed leaves the ledger, and the derived
 * figures come from the component rows rather than from whatever the caller sent.
 *
 * Run with:  pnpm test:phase4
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
  console.log("\nPhase 4 — sampling & laboratory\n" + "=".repeat(48));

  const suffix = randomUUID().slice(0, 8);

  const [org] = await db
    .insert(organisation)
    .values({ legalName: `P4 Org ${suffix}`, organisationType: "proponent", country: "AE" })
    .returning();

  const [lab] = await db
    .insert(organisation)
    .values({
      legalName: `P4 Laboratory ${suffix}`,
      organisationType: "laboratory",
      country: "AE",
      registrationNumber: "ISO-17025",
    })
    .returning();

  const [opUser] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Facility Operator",
      email: `p4-${randomUUID().slice(0, 8)}@example.com`,
    })
    .returning();

  const [proj] = await db
    .insert(project)
    .values({
      projectCode: `P4-${suffix}`,
      projectName: "Phase 4 test project",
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

  const labAccess: ProjectAccess = { ...access, role: "laboratory" };
  const pmAccess: ProjectAccess = { ...access, role: "project_manager" };
  const verifierAccess: ProjectAccess = { ...access, role: "verifier" };

  /* Two eligible gases and one ineligible one, so "eligible mass" is a real
     subset rather than trivially the whole composition. */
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

  const [gasB] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R125-${suffix}`,
      refrigerantName: "Gas B",
      category: "hfc",
      gwp: "3500.00",
      eligible: true,
      methodologyVersion: "1.0",
    })
    .returning();

  const [gasC] = await db
    .insert(refrigerant)
    .values({
      refrigerantCode: `R290-${suffix}`,
      refrigerantName: "Ineligible contaminant",
      category: "blend",
      gwp: "3.00",
      eligible: false,
      methodologyVersion: "1.0",
    })
    .returning();

  const [site] = await db
    .insert(collectionPoint)
    .values({ projectId: proj.id, name: "P4 site", siteReference: `S4-${suffix}` })
    .returning();

  const [asset] = await db
    .insert(equipment)
    .values({
      projectId: proj.id,
      collectionPointId: site.id,
      equipmentReference: `EQ4-${suffix}`,
      equipmentType: "Chiller",
      nameplateCharge: "200.000",
    })
    .returning();

  const [tech] = await db
    .insert(technician)
    .values({
      organisationId: org.id,
      fullName: "P4 Technician",
      technicianReference: `T4-${suffix}`,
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
        containerCode: `P4-${suffix}-${containerSeq}`,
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

  const toLab = async (sampleId: string) => {
    await advanceSample(access, sampleId, "collected");
    await advanceSample(access, sampleId, "in_transit");
    await advanceSample(access, sampleId, "at_lab");
  };

  /* ================= Sample custody ================= */
  section("Sample registration & custody");

  const tank = await mkContainer(500);
  await recoverInto(tank.id, "40.000", gasA.id, "2026-05-01T09:00:00Z");

  let s1: Awaited<ReturnType<typeof createSample>>;

  await test("a sample withdrawal removes its mass from the container", async () => {
    assert.equal(Number(await balance(tank.id)), 40);

    s1 = await createSample(access, {
      projectId: proj.id,
      sourceContainerId: tank.id,
      sampleQuantity: "0.250",
      sampledAt: new Date("2026-05-02T09:00:00Z"),
      samplingMethod: "Liquid phase draw",
      sealReference: `SEAL-${suffix}-1`,
      laboratoryOrganisationId: lab.id,
    });

    assert.equal(
      Number(await balance(tank.id)),
      39.75,
      "the container must be 250 g lighter after the draw",
    );
  });

  await test("the sample names the exact container and seal", async () => {
    assert.equal(s1.sourceContainerId, tank.id);
    assert.equal(s1.sealReference, `SEAL-${suffix}-1`);
    assert.equal(s1.status, "created");
    assert.match(s1.sampleReference, /^S-\d+$/);
  });

  await test("a sample cannot be drawn without a seal reference", async () => {
    await expectRejected(
      () =>
        createSample(access, {
          projectId: proj.id,
          sourceContainerId: tank.id,
          sampleQuantity: "0.100",
          sampledAt: new Date("2026-05-02T10:00:00Z"),
          sealReference: "   ",
        }),
      /seal reference is required/i,
    );
  });

  await test("a sample cannot exceed what the container holds", async () => {
    await expectRejected(
      () =>
        createSample(access, {
          projectId: proj.id,
          sourceContainerId: tank.id,
          sampleQuantity: "500.000",
          sampledAt: new Date("2026-05-02T10:00:00Z"),
          sealReference: `SEAL-${suffix}-over`,
        }),
      /cannot be drawn from it/i,
    );
  });

  await test("an empty container cannot be sampled", async () => {
    const empty = await mkContainer(50);
    await expectRejected(
      () =>
        createSample(access, {
          projectId: proj.id,
          sourceContainerId: empty.id,
          sampleQuantity: "0.100",
          sampledAt: new Date("2026-05-02T10:00:00Z"),
          sealReference: `SEAL-${suffix}-empty`,
        }),
      /is empty/i,
    );
  });

  await test("a verifier cannot register a sample", async () => {
    await expectRejected(
      () =>
        createSample(verifierAccess, {
          projectId: proj.id,
          sourceContainerId: tank.id,
          sampleQuantity: "0.100",
          sampledAt: new Date("2026-05-02T10:00:00Z"),
          sealReference: `SEAL-${suffix}-v`,
        }),
      /does not hold "sample.create"/,
    );
  });

  await test("custody advances one step at a time", async () => {
    await expectRejected(
      () => advanceSample(access, s1.id, "at_lab"),
      /cannot go from "created" to "at_lab"/,
    );

    const collected = await advanceSample(access, s1.id, "collected");
    assert.equal(collected.status, "collected");

    await advanceSample(access, s1.id, "in_transit");
    const atLab = await advanceSample(access, s1.id, "at_lab");
    assert.equal(atLab.status, "at_lab");
  });

  /* ================= Analysis ================= */
  section("Laboratory analysis");

  await test("a result cannot be entered before the sample reaches the lab", async () => {
    const other = await createSample(access, {
      projectId: proj.id,
      sourceContainerId: tank.id,
      sampleQuantity: "0.100",
      sampledAt: new Date("2026-05-03T09:00:00Z"),
      sealReference: `SEAL-${suffix}-2`,
    });

    await expectRejected(
      () =>
        submitAnalysis(labAccess, {
          sampleId: other.id,
          components: [{ speciesCode: gasA.refrigerantCode, concentrationPercent: "100.000" }],
        }),
      /can only be entered once it has reached the laboratory/i,
    );
  });

  await test("a composition that does not total 100% is refused", async () => {
    await expectRejected(
      () =>
        submitAnalysis(labAccess, {
          sampleId: s1.id,
          components: [
            { speciesCode: gasA.refrigerantCode, concentrationPercent: "50.000" },
            { speciesCode: gasB.refrigerantCode, concentrationPercent: "30.000" },
          ],
        }),
      /outside the .* tolerance around 100%/i,
    );
  });

  let a1: Awaited<ReturnType<typeof submitAnalysis>>;

  await test("effective GWP is derived from the components, not from input", async () => {
    a1 = await submitAnalysis(labAccess, {
      sampleId: s1.id,
      laboratoryOrganisationId: lab.id,
      laboratoryReportNumber: "LR-0001",
      analysisMethod: "GC-MS",
      accreditationStatus: "ISO 17025",
      components: [
        { speciesCode: gasA.refrigerantCode, concentrationPercent: "50.000" },
        { speciesCode: gasB.refrigerantCode, concentrationPercent: "45.000" },
        { speciesCode: gasC.refrigerantCode, concentrationPercent: "5.000" },
      ],
    });

    /* 0.50×675 + 0.45×3500 + 0.05×3 = 337.5 + 1575 + 0.15 = 1912.65 */
    assert.equal(
      Number(a1.effectiveGwp),
      1912.65,
      "GWP must be the mass-weighted average of the reported species",
    );
    assert.equal(a1.resultStatus, "submitted");
    assert.equal(a1.version, 1);
  });

  await test("the ineligible fraction is excluded from eligible mass", async () => {
    assert.equal(
      Number(a1.eligibleMassPercent),
      95,
      "the 5% ineligible species is not creditable and must not be counted",
    );
  });

  await test("an unidentified species carries mass but no GWP", async () => {
    const s2 = await createSample(access, {
      projectId: proj.id,
      sourceContainerId: tank.id,
      sampleQuantity: "0.100",
      sampledAt: new Date("2026-05-04T09:00:00Z"),
      sealReference: `SEAL-${suffix}-3`,
    });
    await toLab(s2.id);

    const analysis = await submitAnalysis(labAccess, {
      sampleId: s2.id,
      components: [
        { speciesCode: gasA.refrigerantCode, concentrationPercent: "90.000" },
        { speciesCode: "UNKNOWN-PEAK", concentrationPercent: "10.000" },
      ],
    });

    /* 0.90 × 675 = 607.5, and the unidentified 10% adds nothing. */
    assert.equal(Number(analysis.effectiveGwp), 607.5);
    assert.equal(
      Number(analysis.eligibleMassPercent),
      90,
      "an unidentified fraction is not creditable",
    );
  });

  await test("the sample moves to analysed when a result is entered", async () => {
    const [row] = await db.select().from(sample).where(eq(sample.id, s1.id)).limit(1);
    assert.equal(row.status, "analysed");
  });

  /* ================= QA ================= */
  section("Quality assurance");

  await test("an analysis cannot be accepted without its laboratory report", async () => {
    await expectRejected(
      () => acceptAnalysis(pmAccess, a1.id),
      /report must be attached/i,
    );
  });

  await test("a laboratory cannot accept its own result", async () => {
    await expectRejected(
      () => acceptAnalysis(labAccess, a1.id),
      /does not hold "analysis.accept"/,
    );
  });

  await test("a rejected result sends the sample back to the lab, not to a dead end", async () => {
    const rejected = await rejectAnalysis(
      pmAccess,
      a1.id,
      "Chromatogram shows an unresolved peak; please re-run the sample.",
    );
    assert.equal(rejected.resultStatus, "rejected");

    const [row] = await db.select().from(sample).where(eq(sample.id, s1.id)).limit(1);
    assert.equal(row.status, "at_lab", "the sample is still physically at the laboratory");
  });

  await test("a rejection demands a substantive reason", async () => {
    await expectRejected(
      () => rejectAnalysis(pmAccess, a1.id, "no"),
      /substantive reason/i,
    );
  });

  let a2: Awaited<ReturnType<typeof submitAnalysis>>;

  await test("a revision supersedes the previous result without editing it", async () => {
    a2 = await submitAnalysis(labAccess, {
      sampleId: s1.id,
      laboratoryReportNumber: "LR-0001-R1",
      components: [
        { speciesCode: gasA.refrigerantCode, concentrationPercent: "52.000" },
        { speciesCode: gasB.refrigerantCode, concentrationPercent: "48.000" },
      ],
    });

    assert.equal(a2.version, 2);
    assert.equal(a2.supersedesId, a1.id);

    const [original] = await db
      .select()
      .from(labAnalysis)
      .where(eq(labAnalysis.id, a1.id))
      .limit(1);

    assert.equal(original.resultStatus, "superseded");
    assert.equal(
      Number(original.effectiveGwp),
      1912.65,
      "the superseded figures must survive unchanged for a re-audit",
    );

    /* 0.52×675 + 0.48×3500 = 351 + 1680 = 2031 */
    assert.equal(Number(a2.effectiveGwp), 2031);
    assert.equal(Number(a2.eligibleMassPercent), 100);
  });

  await test("an accepted result makes the container lab-confirmed", async () => {
    const before = await listContainers(proj.id);
    assert.equal(
      before.find((c) => c.code === tank.containerCode)?.labConfirmed,
      false,
      "nothing is confirmed until QA accepts",
    );

    await db.insert(evidenceFile).values({
      projectId: proj.id,
      entityType: "lab_analysis",
      entityId: a2.id,
      documentType: "lab_report",
      filename: "LR-0001-R1.pdf",
      storageKey: `p4/${randomUUID()}`,
      mimeType: "application/pdf",
      fileSize: 4096,
      checksumSha256: randomUUID().replace(/-/g, "").repeat(2),
      uploadedByName: "Lab",
      status: "active",
    });

    const accepted = await acceptAnalysis(pmAccess, a2.id);
    assert.equal(accepted.resultStatus, "accepted");
    assert.ok(accepted.acceptedAt, "acceptance must be timestamped");

    const [row] = await db.select().from(sample).where(eq(sample.id, s1.id)).limit(1);
    assert.equal(row.status, "accepted");

    const after = await listContainers(proj.id);
    assert.equal(
      after.find((c) => c.code === tank.containerCode)?.labConfirmed,
      true,
      "an accepted analysis is what turns the estimate into a measurement",
    );
  });

  await test("an accepted analysis is not silently re-submitted over", async () => {
    await expectRejected(
      () =>
        submitAnalysis(labAccess, {
          sampleId: s1.id,
          components: [{ speciesCode: gasA.refrigerantCode, concentrationPercent: "100.000" }],
        }),
      /already has an accepted analysis/i,
    );
  });

  /* ================= Read models ================= */
  section("Read models behind the sample screens");

  await test("the list carries the live analysis, not a superseded one", async () => {
    const rows = await listSamples(proj.id);
    const row = rows.find((r) => r.reference === s1.sampleReference);

    assert.ok(row, "the sample is missing from the list");
    assert.equal(row.containerCode, tank.containerCode);
    assert.equal(row.status, "accepted");
    assert.equal(row.analysisStatus, "accepted");
    assert.equal(row.effectiveGwp, 2031, "the superseded 1912.65 must not surface here");
  });

  await test("the detail page keeps every version, newest first", async () => {
    const detail = await getSampleByReference(proj.id, s1.sampleReference);
    assert.ok(detail, "sample not found by reference");

    assert.equal(detail.analyses.length, 2, "both versions must be retained");
    assert.equal(detail.analyses[0].version, 2);
    assert.equal(detail.analyses[1].resultStatus, "superseded");
    assert.equal(detail.currentAnalysisId, a2.id);

    const components = detail.analyses[0].components;
    assert.equal(components.length, 2);
    assert.equal(
      components.reduce((sum, c) => sum + c.concentrationPercent, 0),
      100,
    );
    assert.equal(detail.evidence.length, 1, "the laboratory report is attached");
  });

  await test("the QA queue counts only results awaiting a decision", async () => {
    const before = await countAnalysesAwaitingReview(proj.id);

    const s3 = await createSample(access, {
      projectId: proj.id,
      sourceContainerId: tank.id,
      sampleQuantity: "0.100",
      sampledAt: new Date("2026-05-06T09:00:00Z"),
      sealReference: `SEAL-${suffix}-4`,
    });
    await toLab(s3.id);
    await submitAnalysis(labAccess, {
      sampleId: s3.id,
      components: [{ speciesCode: gasA.refrigerantCode, concentrationPercent: "100.000" }],
    });

    assert.equal(await countAnalysesAwaitingReview(proj.id), before + 1);
  });

  /* ================= Exit criteria ================= */
  section("Phase 4 exit criteria");

  await test("every sample traces to a container that actually held material", async () => {
    const samples = await db.select().from(sample).where(eq(sample.projectId, proj.id));
    assert.ok(samples.length >= 4, "expected the samples created above");

    for (const row of samples) {
      const [source] = await db
        .select({ projectId: container.projectId })
        .from(container)
        .where(eq(container.id, row.sourceContainerId))
        .limit(1);

      assert.ok(source, `${row.sampleReference} points at no container`);
      assert.equal(source.projectId, proj.id, `${row.sampleReference} crosses projects`);
      assert.ok(row.sealReference, `${row.sampleReference} has no seal reference`);
    }
  });

  await test("sample withdrawals leave the project conservation identity intact", async () => {
    const rows = await db.execute(
      sql`SELECT project_unaccounted_mass(${proj.id}::uuid) AS unaccounted`,
    );
    assert.equal(
      Number((rows.rows[0] as { unaccounted: string }).unaccounted),
      0,
      "drawn samples must be accounted for as discharged, not lost from the identity",
    );
  });

  await test("no accepted analysis exists without a report on file", async () => {
    const accepted = await db
      .select({ id: labAnalysis.id, reportFileId: labAnalysis.reportFileId })
      .from(labAnalysis)
      .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
      .where(
        sql`${sample.projectId} = ${proj.id}::uuid AND ${labAnalysis.resultStatus} = 'accepted'`,
      );

    for (const row of accepted) {
      if (row.reportFileId) continue;
      const [file] = await db
        .select({ id: evidenceFile.id })
        .from(evidenceFile)
        .where(
          sql`${evidenceFile.entityType} = 'lab_analysis' AND ${evidenceFile.entityId} = ${row.id}::uuid
              AND ${evidenceFile.status} = 'active'`,
        )
        .limit(1);
      assert.ok(file, `analysis ${row.id} was accepted with no report attached`);
    }
  });

  /* ---------------- cleanup ---------------- */
  /* Session-scoped, for the reason documented in phase3.ts. */
  await db.execute(sql`SET session_replication_role = replica`);

  await db.execute(sql`DELETE FROM audit_event WHERE project_id = ${proj.id}::uuid`);
  await db.execute(sql`DELETE FROM evidence_file WHERE project_id = ${proj.id}::uuid`);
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
  await db.execute(
    sql`DELETE FROM refrigerant WHERE id IN (${gasA.id}::uuid, ${gasB.id}::uuid, ${gasC.id}::uuid)`,
  );
  await db.execute(sql`DELETE FROM "user" WHERE id = ${opUser.id}`);
  await db.execute(sql`DELETE FROM organisation WHERE id IN (${org.id}::uuid, ${lab.id}::uuid)`);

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
