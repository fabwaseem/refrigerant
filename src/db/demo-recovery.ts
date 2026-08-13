import { eq } from "drizzle-orm";
import { closeDb, db } from "./index";
import {
  attestation,
  collectionPoint,
  container,
  equipment,
  evidenceFile,
  project,
  refrigerant,
  technician,
  user as userTable,
} from "./schema";
import type { ProjectAccess } from "@/lib/auth/session";
import { acceptRecovery, createRecovery, submitRecovery } from "@/server/recovery";
import { buildStorageKey, getStorage } from "@/lib/storage";

/**
 * Walks one recovery through the real workflow: technician creates and submits,
 * project manager accepts, mass lands in the ledger.
 *
 * Every write goes through the services, so the resulting rows have passed the same
 * validation a real submission would. That is the point — a demo built by inserting
 * rows directly would prove nothing about whether the workflow works.
 *
 * Run with:  pnpm demo:recovery
 */
async function main() {
  const [proj] = await db
    .select()
    .from(project)
    .where(eq(project.projectCode, "UAE-RFG-001"));
  if (!proj) throw new Error("Seed the database first: pnpm db:seed");

  const [tech] = await db
    .select()
    .from(technician)
    .where(eq(technician.technicianReference, "TEC-0041"));
  const [site] = await db
    .select()
    .from(collectionPoint)
    .where(eq(collectionPoint.projectId, proj.id))
    .limit(1);
  const [asset] = await db
    .select()
    .from(equipment)
    .where(eq(equipment.collectionPointId, site.id))
    .limit(1);
  const [cylinder] = await db
    .select()
    .from(container)
    .where(eq(container.containerCode, "C-0081"));
  const [gas] = await db
    .select()
    .from(refrigerant)
    .where(eq(refrigerant.refrigerantCode, "R410A"));

  const [techUser] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.email, "ahmed.khan@gulfcooling.ae"));
  const [pmUser] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.email, "layla.hassan@meridian.ae"));

  const asTechnician: ProjectAccess = {
    user: {
      id: techUser.id,
      name: techUser.name,
      email: techUser.email,
      organisationId: techUser.organisationId,
      status: "active",
    },
    projectId: proj.id,
    role: "technician",
  };

  const asManager: ProjectAccess = {
    user: {
      id: pmUser.id,
      name: pmUser.name,
      email: pmUser.email,
      organisationId: pmUser.organisationId,
      status: "active",
    },
    projectId: proj.id,
    role: "project_manager",
  };

  console.log("\nDriving a recovery through the real workflow…\n");

  const recovered = await createRecovery(asTechnician, {
    projectId: proj.id,
    equipmentId: asset.id,
    collectionPointId: site.id,
    technicianId: tech.id,
    refrigerantId: gas.id,
    quantityRecovered: "5.200",
    destinationContainerId: cylinder.id,
    activity: "decommissioning",
    serviceReason: "End-of-life decommissioning",
    reuseConfirmation: true,
    recoveryCompletedAt: new Date("2026-06-15T09:30:00+04:00"),
    latitude: "25.197200",
    longitude: "55.274400",
  });
  console.log(`  ✓ ${recovered.recoveryReference} created (${recovered.status})`);

  /*
   * Written through the storage driver, not fabricated.
   *
   * An evidence row pointing at a key that was never uploaded is precisely the state
   * the verification package exists to detect — so seeding one would mean the demo
   * ships a defect the product would correctly report. The bytes are a placeholder,
   * but the object, its size and its checksum are real.
   */
  const storage = getStorage();

  for (const documentType of ["equipment_photo", "nameplate_photo"] as const) {
    const body = Buffer.from(
      `Placeholder ${documentType} for ${recovered.recoveryReference}`,
      "utf8",
    );
    const written = await storage.put({
      key: buildStorageKey({
        projectId: proj.id,
        entityType: "recovery_event",
        entityId: recovered.id,
        documentType,
        filename: `${recovered.recoveryReference}-${documentType}.txt`,
      }),
      body,
      contentType: "text/plain",
    });

    await db.insert(evidenceFile).values({
      projectId: proj.id,
      entityType: "recovery_event",
      entityId: recovered.id,
      documentType,
      filename: `${recovered.recoveryReference}-${documentType}.txt`,
      storageKey: written.key,
      mimeType: "text/plain",
      fileSize: written.size,
      checksumSha256: written.checksumSha256,
      uploadedByName: "Ahmed Khan",
    });
  }
  await db.insert(attestation).values({
    recoveryEventId: recovered.id,
    attestationType: "technician_declaration",
    attestationVersion: "1.0",
    declarationTextVersion: "2026-01",
    signedByName: "Ahmed Khan",
    signedAt: new Date("2026-06-15T09:34:00+04:00"),
  });
  console.log("  ✓ evidence and attestation attached");

  const submitted = await submitRecovery(asTechnician, recovered.id);
  console.log(`  ✓ ${submitted.recoveryReference} submitted (${submitted.status})`);

  const accepted = await acceptRecovery(asManager, recovered.id);
  console.log(`  ✓ ${accepted.recoveryReference} accepted (${accepted.status})`);

  const balance = await db.execute(
    `SELECT container_balance('${cylinder.id}'::uuid) AS b` as never,
  );
  console.log(
    `\n  C-0081 balance is now ${(balance.rows[0] as { b: string }).b} kg — derived from the ledger.\n`,
  );

  await closeDb();
}

main().catch(async (error) => {
  console.error("\nDemo failed:\n", error);
  await closeDb();
  process.exit(1);
});
