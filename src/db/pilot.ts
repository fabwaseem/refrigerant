import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "./index";
import {
  attestation,
  collectionPoint,
  container,
  destructionFacility,
  equipment,
  evidenceFile,
  organisation,
  project,
  projectMember,
  refrigerant,
  technician,
  user as userTable,
} from "./schema";
import type { ProjectAccess, SessionUser } from "@/lib/auth/session";
import { createRecovery, acceptRecovery, submitRecovery } from "@/server/recovery";
import { postTransfer } from "@/server/movements";
import { acceptAnalysis, advanceSample, createSample, submitAnalysis } from "@/server/sampling";
import { createShipment, dispatchShipment, receiveShipment } from "@/server/shipment";
import { createDestruction, recordDestroyed } from "@/server/destruction";
import { projectMassBalance, periodReadiness } from "@/server/mass-balance";
import { getStorage } from "@/lib/storage";

/**
 * Pilot dataset — plan §25.
 *
 * Everything operational is created **through the services**, never inserted. That is
 * the whole point: a seeded ledger written with raw INSERTs would contain rows its own
 * posting rules would have rejected, and the first thing anyone would find in a pilot
 * is data the system says is impossible.
 *
 * Run `pnpm db:seed` first — this builds on the master data that creates.
 * Idempotent by refusing to run twice rather than by trying to reconcile: a ledger is
 * append-only, so "re-seed" is not a thing that can mean anything sensible.
 *
 *   pnpm db:pilot
 */

const RECOVERY_COUNT = 30;
const TRANSFER_COUNT = 10;

/** Deterministic pseudo-random, so a pilot dataset is reproducible. */
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function accessFor(user: SessionUser, projectId: string, role: ProjectAccess["role"]): ProjectAccess {
  return { user, projectId, role };
}

async function main() {
  console.log("\nBuilding the pilot dataset (plan §25)…\n");

  const random = makeRandom(20260401);

  const [proj] = await db.select().from(project).limit(1);
  if (!proj) {
    throw new Error("No project found. Run `pnpm db:seed` first.");
  }

  const existing = await db.execute(
    sql`SELECT count(*)::int AS n FROM recovery_event WHERE project_id = ${proj.id}::uuid`,
  );
  if (Number((existing.rows[0] as { n: number }).n) > 0) {
    console.log("This project already has recovery events.");
    console.log("The ledger is append-only, so the pilot dataset is not re-applied.");
    console.log("Use `pnpm db:reset` followed by `pnpm db:seed` for a clean run.\n");
    await closeDb();
    return;
  }

  /* ---------------- Who does what ---------------- */
  const members = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: projectMember.role,
      organisationId: userTable.organisationId,
    })
    .from(projectMember)
    .innerJoin(userTable, eq(userTable.id, projectMember.userId))
    .where(eq(projectMember.projectId, proj.id));

  const pick = (role: string) => {
    const found = members.find((m) => m.role === role);
    if (!found) throw new Error(`The seed has no ${role}. Run \`pnpm db:seed\`.`);
    return found;
  };

  const toUser = (m: (typeof members)[number]): SessionUser => ({
    id: m.id,
    name: m.name,
    email: m.email,
    organisationId: m.organisationId,
    status: "active",
  });

  const manager = pick("project_manager");
  const facility = pick("facility_operator");
  const lab = pick("laboratory");
  const destination = pick("destruction_facility");

  const pm = accessFor(toUser(manager), proj.id, "project_manager");
  const op = accessFor(toUser(facility), proj.id, "facility_operator");
  const labAccess = accessFor(toUser(lab), proj.id, "laboratory");
  const destAccess = accessFor(toUser(destination), proj.id, "destruction_facility");

  /* ---------------- Master data ---------------- */
  const [sites, assets, techs, gases, cylinders] = await Promise.all([
    db.select().from(collectionPoint).where(eq(collectionPoint.projectId, proj.id)),
    db.select().from(equipment).where(eq(equipment.projectId, proj.id)),
    db.select().from(technician),
    db.select().from(refrigerant),
    db
      .select()
      .from(container)
      .where(eq(container.projectId, proj.id))
      .orderBy(container.containerCode),
  ]);

  /*
   * Only technicians who could actually sign for the work.
   *
   * The seed deliberately carries a suspended technician and licences with a range of
   * expiry dates — that is what real master data looks like. A pilot script that fed
   * them into `createRecovery` anyway would be testing the guard rather than building
   * a dataset, and the guard is already tested. Picking eligible people is what an
   * operator does, so it is what this does.
   */
  const eligibleTechs = techs.filter((t) => t.status === "active");
  if (eligibleTechs.length === 0) {
    throw new Error("No active technician in the seed — run `pnpm db:seed`.");
  }

  const recoveryCylinders = cylinders.filter((c) => c.containerType === "recovery_cylinder");
  const transportCylinders = cylinders.filter((c) => c.containerType === "transport_cylinder");
  const tanks = cylinders.filter((c) => c.containerType === "aggregation_tank");

  if (recoveryCylinders.length < 12 || tanks.length < 2) {
    throw new Error("Expected the seeded container set. Run `pnpm db:seed`.");
  }

  const gasByCode = new Map(gases.map((g) => [g.refrigerantCode, g]));
  const storage = getStorage();

  /** Attaches a plausible evidence file so records can actually reach `accepted`. */
  const attach = async (
    entityType: string,
    entityId: string,
    documentType: "equipment_photo" | "nameplate_photo" | "lab_report" | "destruction_certificate" | "transport_document",
    body: string,
  ) => {
    const key = `pilot/${proj.id}/${entityType}/${entityId}/${documentType}-${Date.now().toString(36)}`;
    const written = await storage.put({
      key,
      body: Buffer.from(body, "utf8"),
      contentType: "text/plain",
    });

    await db.insert(evidenceFile).values({
      projectId: proj.id,
      entityType,
      entityId,
      documentType,
      filename: `${documentType}.txt`,
      storageKey: written.key,
      mimeType: "text/plain",
      fileSize: written.size,
      checksumSha256: written.checksumSha256,
      uploadedBy: facility.id,
      uploadedByName: facility.name,
      status: "active",
    });
  };

  /* ================= 30 recoveries ================= */
  const recoveries: { id: string; reference: string; containerId: string }[] = [];
  let day = 0;

  for (let i = 0; i < RECOVERY_COUNT; i += 1) {
    const asset = assets[i % assets.length];
    const site = sites.find((s) => s.id === asset.collectionPointId) ?? sites[0];
    const cylinder = recoveryCylinders[i % 12];

    /* Dates advance first, so everything below is judged against the date of the
       work rather than against a value that changes afterwards. */
    day += 1 + Math.floor(random() * 2);
    const at = new Date(Date.UTC(2026, 2, 2 + day, 8 + (i % 6), 15));

    /* Eligibility is per event: a licence that lapses partway through the dataset
       stops that person appearing on later recoveries instead of failing the run. */
    const available = eligibleTechs.filter(
      (t) => !t.licenceExpiry || new Date(t.licenceExpiry) >= at,
    );
    if (available.length === 0) {
      throw new Error(
        `No technician holds a valid licence on ${at.toISOString().slice(0, 10)}`,
      );
    }
    const tech = available[i % available.length];

    const gasCode = asset.nameplateRefrigerantId
      ? (gases.find((g) => g.id === asset.nameplateRefrigerantId)?.refrigerantCode ?? "R134a")
      : "R134a";
    const gas = gasByCode.get(gasCode) ?? gases[0];

    /* 3–28 kg, quantised to 100 g — a plausible service charge, not a round number. */
    const quantity = (3 + random() * 25).toFixed(1);

    const record = await createRecovery(pm, {
      projectId: proj.id,
      equipmentId: asset.id,
      collectionPointId: site.id,
      technicianId: tech.id,
      refrigerantId: gas.id,
      quantityRecovered: quantity,
      destinationContainerId: cylinder.id,
      activity: i % 5 === 0 ? "decommissioning" : "service",
      serviceReason: i % 5 === 0 ? null : "Scheduled maintenance",
      reuseConfirmation: true,
      existingIncentiveConfirmation: false,
      recoveryCompletedAt: at,
      latitude: site.latitude,
      longitude: site.longitude,
    });

    await attach("recovery_event", record.id, "equipment_photo", `Equipment ${asset.equipmentReference}`);
    await attach("recovery_event", record.id, "nameplate_photo", `Nameplate ${asset.serialNumber ?? ""}`);

    await db.insert(attestation).values({
      recoveryEventId: record.id,
      attestationType: "technician_declaration",
      attestationVersion: "1.0",
      declarationTextVersion: "1.0",
      signedBy: facility.id,
      signedByName: tech.fullName,
      signedAt: at,
    });

    await submitRecovery(pm, record.id);

    /* Two are deliberately left in review — a pilot with nothing outstanding is not
       a realistic pilot, and the readiness screen should have something to say. */
    if (i < RECOVERY_COUNT - 2) {
      await acceptRecovery(pm, record.id, "Evidence complete, quantities consistent");
      recoveries.push({ id: record.id, reference: record.recoveryReference, containerId: cylinder.id });
    }
  }

  console.log(`  ✓ ${RECOVERY_COUNT} recoveries (${recoveries.length} accepted into the ledger)`);

  /* ================= 10 transfers ================= */
  const balanceOf = async (id: string) => {
    const rows = await db.execute(sql`SELECT container_balance(${id}::uuid) AS b`);
    return Number((rows.rows[0] as { b: string }).b);
  };

  let transfers = 0;
  let exceptionsRaised = 0;

  for (let i = 0; i < TRANSFER_COUNT; i += 1) {
    const tank = tanks[i % tanks.length];
    const sources: { containerId: string; quantity: string }[] = [];

    /* Consolidate two or three cylinders at a time — the shape a facility actually
       works in, and what makes the lineage graph worth looking at. */
    const width = 2 + (i % 2);
    for (let j = 0; j < width; j += 1) {
      const cylinder = recoveryCylinders[(i * 3 + j) % 12];
      const balance = await balanceOf(cylinder.id);
      if (balance <= 0) continue;
      if (sources.some((s) => s.containerId === cylinder.id)) continue;
      sources.push({ containerId: cylinder.id, quantity: balance.toFixed(3) });
    }

    if (sources.length === 0) continue;

    const total = sources.reduce((sum, s) => sum + Number(s.quantity), 0);

    /* Most transfers are clean; two carry a deliberate discrepancy so the exception
       queue and the mass-balance screen have something real in them (§25). */
    let received = total;
    let resolution: "record_loss" | "raise_exception" | null = null;

    if (i === 3) {
      received = Math.round((total - 0.45) * 1000) / 1000; // warning band
      resolution = "record_loss";
    } else if (i === 7) {
      received = Math.round((total - 1.1) * 1000) / 1000; // material — blocks a lock
      resolution = "raise_exception";
    } else if (i % 2 === 0) {
      received = Math.round((total - 0.08) * 1000) / 1000; // within tolerance
    }

    const result = await postTransfer({
      access: op,
      projectId: proj.id,
      occurredAt: new Date(Date.UTC(2026, 3, 5 + i * 2, 10, 0)),
      sources,
      destinationContainerId: tank.id,
      receivedQuantity: received.toFixed(3),
      resolution,
      lossReason: resolution ? "Hose purge on disconnect" : null,
      notes: `Consolidation of ${sources.length} cylinders`,
    });

    transfers += 1;
    if (result.exceptionReference) exceptionsRaised += 1;
  }

  console.log(`  ✓ ${transfers} consolidations (${exceptionsRaised} raised an exception)`);

  /* ================= 3 samples, 3 analyses ================= */
  const [labOrg] = await db
    .select()
    .from(organisation)
    .where(eq(organisation.organisationType, "laboratory"))
    .limit(1);

  const sampleTargets = [tanks[0], tanks[1], recoveryCylinders[0]];
  let analyses = 0;
  const acceptedAnalyses: string[] = [];

  for (const [index, target] of sampleTargets.entries()) {
    const balance = await balanceOf(target.id);
    if (balance <= 0.5) continue;

    const record = await createSample(op, {
      projectId: proj.id,
      sourceContainerId: target.id,
      sampleQuantity: "0.250",
      sampledAt: new Date(Date.UTC(2026, 4, 4 + index * 3, 9, 30)),
      samplingMethod: "Liquid phase draw",
      sealReference: `SEAL-${String(4821 + index * 17).padStart(6, "0")}`,
      laboratoryOrganisationId: labOrg?.id ?? null,
    });

    await advanceSample(op, record.id, "collected");
    await advanceSample(op, record.id, "in_transit");
    await advanceSample(op, record.id, "at_lab");

    /* A realistic mixed composition: mostly the declared gas, with a small
       ineligible fraction so the eligible mass is genuinely a subset. */
    const analysis = await submitAnalysis(labAccess, {
      sampleId: record.id,
      laboratoryOrganisationId: labOrg?.id ?? null,
      laboratoryReportNumber: `LR-2026-${String(1180 + index * 7)}`,
      analysisDate: `2026-05-${String(10 + index * 3).padStart(2, "0")}`,
      analysisMethod: "GC-MS",
      accreditationStatus: "ISO/IEC 17025",
      moistureResultPpm: (8 + index * 3).toFixed(1),
      residueResultPercent: "0.020",
      components: [
        { speciesCode: "R134a", concentrationPercent: (94 - index).toFixed(3) },
        { speciesCode: "R410A", concentrationPercent: (4 + index).toFixed(3) },
        { speciesCode: "R22", concentrationPercent: "2.000" },
      ],
    });

    await attach("lab_analysis", analysis.id, "lab_report", `Chromatogram for ${record.sampleReference}`);

    /* The last one is left submitted, so the QA queue is not empty. */
    if (index < 2) {
      await acceptAnalysis(pm, analysis.id);
      acceptedAnalyses.push(analysis.id);
    }
    analyses += 1;
  }

  console.log(`  ✓ ${analyses} samples analysed (${acceptedAnalyses.length} accepted)`);

  /* ================= 2 shipments ================= */
  const [dest] = await db
    .select()
    .from(destructionFacility)
    .where(eq(destructionFacility.status, "active"))
    .limit(1);

  if (!dest) throw new Error("No destruction facility in the seed.");

  const shipmentTargets = [
    [tanks[0].id],
    [tanks[1].id, transportCylinders[0]?.id].filter(Boolean) as string[],
  ];

  let shipments = 0;

  for (const [index, containerIds] of shipmentTargets.entries()) {
    const usable: string[] = [];
    for (const id of containerIds) {
      if ((await balanceOf(id)) > 0) usable.push(id);
    }
    if (usable.length === 0) continue;

    const record = await createShipment(op, {
      projectId: proj.id,
      destinationFacilityId: dest.id,
      containerIds: usable,
      transportDocumentReference: `TD-2026-${String(3310 + index * 9)}`,
      vehicleReference: index === 0 ? "DXB-44712" : "DXB-51908",
    });

    await attach("shipment", record.id, "transport_document", `Consignment note ${record.shipmentReference}`);

    await dispatchShipment(op, record.id, {
      dispatchDate: new Date(Date.UTC(2026, 4, 20 + index * 4, 7, 0)),
    });

    const lines = await db.execute(sql`
      SELECT container_id AS "containerId", dispatch_net_weight AS "net"
      FROM shipment_line WHERE shipment_id = ${record.id}::uuid
    `);

    /* The second load arrives light — an in-transit loss is the most common real
       discrepancy, and a pilot that never sees one teaches the wrong habit. */
    const shrink = index === 1 ? 0.6 : 0;

    await receiveShipment(destAccess, record.id, {
      receiptDate: new Date(Date.UTC(2026, 4, 21 + index * 4, 15, 30)),
      lines: (lines.rows as unknown as { containerId: string; net: string }[]).map(
        (line, i) => ({
          containerId: line.containerId,
          receivedNetWeight: (Number(line.net) - (i === 0 ? shrink : 0)).toFixed(3),
        }),
      ),
      resolution: shrink > 0 ? "record_loss" : null,
      lossReason: shrink > 0 ? "Valve seep identified on arrival inspection" : null,
    });

    shipments += 1;
  }

  console.log(`  ✓ ${shipments} shipments dispatched and received`);

  /* ================= 2 destruction events ================= */
  let destructions = 0;

  for (const [index, tank] of tanks.entries()) {
    const balance = await balanceOf(tank.id);
    if (balance <= 0) continue;

    const batch = await createDestruction(pm, {
      projectId: proj.id,
      destructionFacilityId: dest.id,
      labAnalysisId: acceptedAnalyses[index] ?? acceptedAnalyses[0] ?? null,
      destructionDate: new Date(Date.UTC(2026, 5, 3 + index * 6, 11, 0)),
      batchReference: `BATCH-2026-${String(41 + index)}`,
      containerIds: [tank.id],
    });

    await recordDestroyed(pm, batch.id, {
      destroyedQuantity: batch.eligibleQuantity,
      certificateReference: `CERT-ABC-2026-${String(770 + index * 3)}`,
      residualQuantity: "0.003",
    });

    await attach(
      "destruction_event",
      batch.id,
      "destruction_certificate",
      `Destruction certificate for ${batch.destructionReference}`,
    );

    /* Deliberately NOT approved: approval is a decision, and a pilot dataset that
       pre-approves its own batches removes the one step a reviewer most needs to
       practise. */
    destructions += 1;
  }

  console.log(`  ✓ ${destructions} destruction events awaiting approval`);

  /* ================= What the pilot team will see ================= */
  const [balance, readiness] = await Promise.all([
    projectMassBalance(proj.id),
    periodReadiness(proj.id),
  ]);

  const [exceptionCount] = await db.execute(
    sql`SELECT count(*)::int AS n FROM exception WHERE project_id = ${proj.id}::uuid AND status <> 'resolved'`,
  ).then((r) => r.rows as { n: number }[]);

  console.log("\nMass balance");
  console.log(`  recovered      ${balance.recovered} kg`);
  console.log(`  held           ${balance.held} kg`);
  console.log(`  destroyed      ${balance.destroyed} kg`);
  console.log(`  other outflows ${balance.otherOutflows} kg`);
  console.log(`  losses         ${balance.losses} kg`);
  console.log(`  unaccounted    ${balance.unaccounted} kg  ${balance.reconciles ? "✓" : "✗ DEFECT"}`);

  console.log(`\n${exceptionCount.n} open exceptions · ${readiness.blockers} blocking checks`);
  for (const check of readiness.checks.filter((c) => c.state === "fail")) {
    console.log(`  ${check.blocking ? "✗" : "·"} ${check.label}: ${check.detail}`);
  }

  console.log("\nThe outstanding items above are deliberate. A pilot dataset where");
  console.log("everything already passes cannot teach anyone how to close a period.\n");

  if (!balance.reconciles) {
    throw new Error("Conservation does not hold in the pilot dataset — this is a bug.");
  }

  await closeDb();
}

main().catch(async (error) => {
  console.error("\nPilot dataset failed:\n", error);
  await closeDb();
  process.exit(1);
});
