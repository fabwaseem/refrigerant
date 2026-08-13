import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  attestation,
  collectionPoint,
  container,
  equipment,
  evidenceFile,
  materialEvent,
  projectConfig,
  recoveryEvent,
  refrigerant,
  technician,
  user as userTable,
} from "@/db/schema";

/**
 * Read models for the recovery screens.
 *
 * These are the queries the UI actually needs, shaped for the table and the detail
 * page. They are deliberately separate from the write services in `src/server/recovery.ts`
 * so a read path can be optimised without touching workflow logic.
 */

export type RecoveryListRow = {
  reference: string;
  recoveredAt: string;
  site: string;
  technician: string;
  refrigerant: string;
  quantity: string;
  container: string;
  status: string;
  evidenceCount: number;
  hasAttestation: boolean;
};

export async function listRecoveries(projectId: string): Promise<RecoveryListRow[]> {
  const rows = await db
    .select({
      id: recoveryEvent.id,
      reference: recoveryEvent.recoveryReference,
      recoveredAt: recoveryEvent.recoveryCompletedAt,
      site: collectionPoint.name,
      technician: technician.fullName,
      refrigerant: refrigerant.refrigerantCode,
      quantity: recoveryEvent.quantityRecovered,
      container: container.containerCode,
      status: recoveryEvent.status,
      /* Counted in SQL: doing it per row in JS is the classic N+1. */
      evidenceCount: sql<number>`(
        SELECT count(*)::int FROM ${evidenceFile}
        WHERE ${evidenceFile.entityType} = 'recovery_event'
          AND ${evidenceFile.entityId} = ${recoveryEvent.id}
          AND ${evidenceFile.status} = 'active'
      )`,
      hasAttestation: sql<boolean>`EXISTS (
        SELECT 1 FROM ${attestation}
        WHERE ${attestation.recoveryEventId} = ${recoveryEvent.id}
      )`,
    })
    .from(recoveryEvent)
    .leftJoin(collectionPoint, eq(collectionPoint.id, recoveryEvent.collectionPointId))
    .leftJoin(technician, eq(technician.id, recoveryEvent.technicianId))
    .leftJoin(refrigerant, eq(refrigerant.id, recoveryEvent.refrigerantId))
    .leftJoin(container, eq(container.id, recoveryEvent.destinationContainerId))
    .where(eq(recoveryEvent.projectId, projectId))
    .orderBy(desc(recoveryEvent.recoveryCompletedAt));

  return rows.map((r) => ({
    reference: r.reference,
    recoveredAt: r.recoveredAt.toISOString(),
    site: r.site ?? "—",
    technician: r.technician ?? "—",
    refrigerant: r.refrigerant ?? "—",
    quantity: r.quantity,
    container: r.container ?? "—",
    status: r.status,
    evidenceCount: Number(r.evidenceCount),
    hasAttestation: Boolean(r.hasAttestation),
  }));
}

export async function getRecoveryByReference(projectId: string, reference: string) {
  const [row] = await db
    .select({
      recovery: recoveryEvent,
      site: collectionPoint,
      equipment,
      technician,
      container,
      refrigerant,
      eventReference: materialEvent.eventReference,
      submittedByName: userTable.name,
    })
    .from(recoveryEvent)
    .leftJoin(collectionPoint, eq(collectionPoint.id, recoveryEvent.collectionPointId))
    .leftJoin(equipment, eq(equipment.id, recoveryEvent.equipmentId))
    .leftJoin(technician, eq(technician.id, recoveryEvent.technicianId))
    .leftJoin(container, eq(container.id, recoveryEvent.destinationContainerId))
    .leftJoin(refrigerant, eq(refrigerant.id, recoveryEvent.refrigerantId))
    .leftJoin(materialEvent, eq(materialEvent.id, recoveryEvent.materialEventId))
    .leftJoin(userTable, eq(userTable.id, recoveryEvent.submittedBy))
    .where(
      and(
        eq(recoveryEvent.projectId, projectId),
        eq(recoveryEvent.recoveryReference, reference),
      ),
    )
    .limit(1);

  if (!row) return null;

  const evidence = await db
    .select()
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.entityType, "recovery_event"),
        eq(evidenceFile.entityId, row.recovery.id),
        eq(evidenceFile.status, "active"),
      ),
    );

  const [signed] = await db
    .select()
    .from(attestation)
    .where(eq(attestation.recoveryEventId, row.recovery.id))
    .limit(1);

  const [config] = await db
    .select()
    .from(projectConfig)
    .where(eq(projectConfig.projectId, projectId))
    .limit(1);

  return { ...row, evidence, attestation: signed ?? null, config: config ?? null };
}

/** Options for the mobile capture flow. */
export async function getRecoveryFormOptions(projectId: string) {
  const [sites, assets, cylinders, gases, techs] = await Promise.all([
    db
      .select()
      .from(collectionPoint)
      .where(
        and(eq(collectionPoint.projectId, projectId), eq(collectionPoint.status, "active")),
      ),
    db
      .select()
      .from(equipment)
      .where(and(eq(equipment.projectId, projectId), eq(equipment.status, "active"))),
    db
      .select({
        id: container.id,
        code: container.containerCode,
        containerType: container.containerType,
        capacity: container.maximumCapacity,
        status: container.status,
        balance: sql<string>`container_balance(${container.id})`,
      })
      .from(container)
      .where(eq(container.projectId, projectId)),
    db.select().from(refrigerant),
    db.select().from(technician).where(eq(technician.status, "active")),
  ]);

  return { sites, equipment: assets, containers: cylinders, refrigerants: gases, technicians: techs };
}

export async function countRecoveriesNeedingReview(projectId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(recoveryEvent)
    .where(
      and(
        eq(recoveryEvent.projectId, projectId),
        sql`${recoveryEvent.status} IN ('submitted','under_review')`,
      ),
    );
  return Number(row?.n ?? 0);
}
