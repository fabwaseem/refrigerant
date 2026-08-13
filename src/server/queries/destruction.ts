import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  destructionEvent,
  destructionFacility,
  evidenceFile,
  labAnalysis,
  labComponent,
  refrigerant,
  sample,
  shipment,
  user as userTable,
} from "@/db/schema";

/**
 * Read models for the destruction screens.
 *
 * Every row carries feed, eligible and destroyed together. Showing "destroyed" alone
 * would be the single most misreadable number in the product — it is only meaningful
 * against what was fed and what the analysis said was creditable.
 */

export type DestructionListRow = {
  reference: string;
  facility: string;
  batchReference: string | null;
  destructionDate: string;
  feed: number;
  eligible: number;
  destroyed: number;
  status: string;
  certificateReference: string | null;
  hasCertificateFile: boolean;
};

export async function listDestructions(projectId: string): Promise<DestructionListRow[]> {
  const rows = await db
    .select({
      reference: destructionEvent.destructionReference,
      facility: destructionFacility.facilityName,
      batchReference: destructionEvent.batchReference,
      destructionDate: destructionEvent.destructionDate,
      feed: destructionEvent.feedQuantity,
      eligible: destructionEvent.eligibleQuantity,
      destroyed: destructionEvent.destroyedQuantity,
      status: destructionEvent.status,
      certificateReference: destructionEvent.certificateReference,
      hasCertificateFile: sql<boolean>`EXISTS (
        SELECT 1 FROM ${evidenceFile}
        WHERE ${evidenceFile.entityType} = 'destruction_event'
          AND ${evidenceFile.entityId} = ${destructionEvent.id}
          AND ${evidenceFile.status} = 'active'
      )`,
    })
    .from(destructionEvent)
    .leftJoin(
      destructionFacility,
      eq(destructionFacility.id, destructionEvent.destructionFacilityId),
    )
    .where(eq(destructionEvent.projectId, projectId))
    .orderBy(desc(destructionEvent.destructionDate));

  return rows.map((row) => ({
    reference: row.reference,
    facility: row.facility ?? "—",
    batchReference: row.batchReference,
    destructionDate: row.destructionDate.toISOString(),
    feed: Number(row.feed),
    eligible: Number(row.eligible),
    destroyed: Number(row.destroyed),
    status: row.status,
    certificateReference: row.certificateReference,
    hasCertificateFile: Boolean(row.hasCertificateFile),
  }));
}

export async function getDestructionByReference(projectId: string, reference: string) {
  const [row] = await db
    .select({
      destruction: destructionEvent,
      facility: destructionFacility,
      shipmentReference: shipment.shipmentReference,
      approvedByName: userTable.name,
    })
    .from(destructionEvent)
    .leftJoin(
      destructionFacility,
      eq(destructionFacility.id, destructionEvent.destructionFacilityId),
    )
    .leftJoin(shipment, eq(shipment.id, destructionEvent.shipmentId))
    .leftJoin(userTable, eq(userTable.id, destructionEvent.approvedBy))
    .where(
      and(
        eq(destructionEvent.projectId, projectId),
        eq(destructionEvent.destructionReference, reference),
      ),
    )
    .limit(1);

  if (!row) return null;

  /* The containers this batch consumed, straight from the ledger rather than a
     separate list that could drift from what was actually posted. Matched on the
     feed event's source reference, which `createDestruction` stamps with this
     batch's reference. */
  const fed = await db.execute(sql`
    SELECT c.container_code AS "code", m.quantity AS "quantity", e.event_reference AS "eventReference"
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    JOIN container c ON c.id = m.source_container_id
    WHERE e.project_id = ${projectId}::uuid
      AND e.event_type = 'destruction_feed'
      AND e.status = 'posted' AND e.voided_at IS NULL
      AND e.source_reference = ${row.destruction.destructionReference}
    ORDER BY c.container_code
  `);

  const [analysis, evidence, audit] = await Promise.all([
    row.destruction.labAnalysisId
      ? db
          .select({
            analysis: labAnalysis,
            sampleReference: sample.sampleReference,
          })
          .from(labAnalysis)
          .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
          .where(eq(labAnalysis.id, row.destruction.labAnalysisId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(evidenceFile)
      .where(
        and(
          eq(evidenceFile.entityType, "destruction_event"),
          eq(evidenceFile.entityId, row.destruction.id),
          eq(evidenceFile.status, "active"),
        ),
      ),
    db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.entityType, "destruction_event"),
          eq(auditEvent.entityId, row.destruction.id),
        ),
      )
      .orderBy(desc(auditEvent.occurredAt)),
  ]);

  const components = row.destruction.labAnalysisId
    ? await db
        .select({
          speciesCode: labComponent.speciesCode,
          concentrationPercent: labComponent.concentrationPercent,
          gwp: refrigerant.gwp,
          eligible: refrigerant.eligible,
        })
        .from(labComponent)
        .leftJoin(refrigerant, eq(refrigerant.id, labComponent.refrigerantId))
        .where(eq(labComponent.labAnalysisId, row.destruction.labAnalysisId))
        .orderBy(desc(labComponent.concentrationPercent))
    : [];

  return {
    ...row.destruction,
    facility: row.facility,
    shipmentReference: row.shipmentReference,
    approvedByName: row.approvedByName,
    feed: Number(row.destruction.feedQuantity),
    eligible: Number(row.destruction.eligibleQuantity),
    destroyed: Number(row.destruction.destroyedQuantity),
    residual: Number(row.destruction.residualQuantity),
    fed: (fed.rows as unknown as { code: string; quantity: string; eventReference: string }[]).map(
      (line) => ({ ...line, quantity: Number(line.quantity) }),
    ),
    analysis: analysis[0]
      ? {
          ...analysis[0].analysis,
          sampleReference: analysis[0].sampleReference,
          components: components.map((c) => ({
            speciesCode: c.speciesCode,
            concentrationPercent: Number(c.concentrationPercent),
            gwp: c.gwp == null ? null : Number(c.gwp),
            eligible: c.eligible,
          })),
        }
      : null,
    evidence,
    audit,
  };
}

/** Accepted analyses available as an eligibility basis. */
export async function getAcceptedAnalyses(projectId: string) {
  return db
    .select({
      id: labAnalysis.id,
      sampleReference: sample.sampleReference,
      effectiveGwp: labAnalysis.effectiveGwp,
      eligibleMassPercent: labAnalysis.eligibleMassPercent,
      acceptedAt: labAnalysis.acceptedAt,
    })
    .from(labAnalysis)
    .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
    .where(
      and(eq(sample.projectId, projectId), eq(labAnalysis.resultStatus, "accepted")),
    )
    .orderBy(desc(labAnalysis.acceptedAt));
}

/** Received shipments that have not yet been consumed by a destruction event. */
export async function getReceivedShipments(projectId: string) {
  return db
    .select({
      id: shipment.id,
      reference: shipment.shipmentReference,
      receiptDate: shipment.receiptDate,
      facilityId: shipment.destinationFacilityId,
    })
    .from(shipment)
    .where(and(eq(shipment.projectId, projectId), eq(shipment.status, "received")))
    .orderBy(desc(shipment.receiptDate));
}
