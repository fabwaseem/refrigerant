import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  container,
  destructionFacility,
  evidenceFile,
  exception,
  organisation,
  shipment,
  shipmentLine,
} from "@/db/schema";

/**
 * Read models for the shipment screens.
 *
 * Dispatch and receipt totals are both carried, because the pair is the point: a
 * shipment with only one of them recorded is a shipment nobody has reconciled.
 */

const orgName = sql<string>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`;

export type ShipmentListRow = {
  reference: string;
  destination: string;
  transporter: string | null;
  containers: number;
  dispatched: number;
  received: number | null;
  variance: number | null;
  dispatchDate: string | null;
  receiptDate: string | null;
  status: string;
  hasOpenException: boolean;
};

export async function listShipments(projectId: string): Promise<ShipmentListRow[]> {
  const rows = await db
    .select({
      reference: shipment.shipmentReference,
      destination: destructionFacility.facilityName,
      transporter: orgName,
      dispatchDate: shipment.dispatchDate,
      receiptDate: shipment.receiptDate,
      status: shipment.status,
      containers: sql<number>`(
        SELECT count(*)::int FROM ${shipmentLine}
        WHERE ${shipmentLine.shipmentId} = ${shipment.id}
      )`,
      dispatched: sql<string>`(
        SELECT COALESCE(SUM(${shipmentLine.dispatchNetWeight}), 0) FROM ${shipmentLine}
        WHERE ${shipmentLine.shipmentId} = ${shipment.id}
      )`,
      /* NULL until every line has been weighed in — a partial total would read as a
         reconciled shipment that happens to be short. */
      received: sql<string | null>`(
        SELECT CASE WHEN bool_and(${shipmentLine.receivedNetWeight} IS NOT NULL)
                    THEN SUM(${shipmentLine.receivedNetWeight}) END
        FROM ${shipmentLine} WHERE ${shipmentLine.shipmentId} = ${shipment.id}
      )`,
      hasOpenException: sql<boolean>`EXISTS (
        SELECT 1 FROM ${exception}
        WHERE ${exception.affectedEntityType} = 'shipment'
          AND ${exception.affectedEntityId} = ${shipment.id}
          AND ${exception.status} <> 'resolved'
      )`,
    })
    .from(shipment)
    .leftJoin(destructionFacility, eq(destructionFacility.id, shipment.destinationFacilityId))
    .leftJoin(organisation, eq(organisation.id, shipment.transporterOrganisationId))
    .where(eq(shipment.projectId, projectId))
    .orderBy(desc(shipment.createdAt));

  return rows.map((row) => {
    const dispatched = Number(row.dispatched);
    const received = row.received == null ? null : Number(row.received);

    return {
      reference: row.reference,
      destination: row.destination ?? "—",
      transporter: row.transporter ?? null,
      containers: Number(row.containers),
      dispatched,
      received,
      variance: received == null ? null : Math.round((dispatched - received) * 1000) / 1000,
      dispatchDate: row.dispatchDate?.toISOString() ?? null,
      receiptDate: row.receiptDate?.toISOString() ?? null,
      status: row.status,
      hasOpenException: Boolean(row.hasOpenException),
    };
  });
}

export async function getShipmentByReference(projectId: string, reference: string) {
  const [row] = await db
    .select({
      shipment,
      facility: destructionFacility,
      transporter: orgName,
    })
    .from(shipment)
    .leftJoin(destructionFacility, eq(destructionFacility.id, shipment.destinationFacilityId))
    .leftJoin(organisation, eq(organisation.id, shipment.transporterOrganisationId))
    .where(
      and(eq(shipment.projectId, projectId), eq(shipment.shipmentReference, reference)),
    )
    .limit(1);

  if (!row) return null;

  const [lines, evidence, exceptions, audit] = await Promise.all([
    db
      .select({
        id: shipmentLine.id,
        containerId: shipmentLine.containerId,
        code: container.containerCode,
        containerType: container.containerType,
        dispatchNetWeight: shipmentLine.dispatchNetWeight,
        dispatchGrossWeight: shipmentLine.dispatchGrossWeight,
        receivedNetWeight: shipmentLine.receivedNetWeight,
        receivedGrossWeight: shipmentLine.receivedGrossWeight,
        tareWeight: container.tareWeight,
      })
      .from(shipmentLine)
      .innerJoin(container, eq(container.id, shipmentLine.containerId))
      .where(eq(shipmentLine.shipmentId, row.shipment.id))
      .orderBy(asc(container.containerCode)),
    db
      .select()
      .from(evidenceFile)
      .where(
        and(
          eq(evidenceFile.entityType, "shipment"),
          eq(evidenceFile.entityId, row.shipment.id),
          eq(evidenceFile.status, "active"),
        ),
      ),
    db
      .select()
      .from(exception)
      .where(
        and(
          eq(exception.affectedEntityType, "shipment"),
          eq(exception.affectedEntityId, row.shipment.id),
        ),
      )
      .orderBy(desc(exception.detectedAt)),
    db
      .select()
      .from(auditEvent)
      .where(
        and(eq(auditEvent.entityType, "shipment"), eq(auditEvent.entityId, row.shipment.id)),
      )
      .orderBy(desc(auditEvent.occurredAt)),
  ]);

  const dispatched = lines.reduce((sum, l) => sum + Number(l.dispatchNetWeight), 0);
  const weighedIn = lines.every((l) => l.receivedNetWeight != null);
  const received = weighedIn
    ? lines.reduce((sum, l) => sum + Number(l.receivedNetWeight), 0)
    : null;

  return {
    ...row.shipment,
    facility: row.facility,
    transporter: row.transporter ?? null,
    lines: lines.map((l) => ({
      ...l,
      dispatchNet: Number(l.dispatchNetWeight),
      receivedNet: l.receivedNetWeight == null ? null : Number(l.receivedNetWeight),
      tare: Number(l.tareWeight),
    })),
    dispatched,
    received,
    variance: received == null ? null : Math.round((dispatched - received) * 1000) / 1000,
    evidence,
    exceptions,
    audit,
  };
}

/** Containers that can join a new shipment: holding material, not already away. */
export async function getShippableContainers(projectId: string) {
  const rows = await db
    .select({
      id: container.id,
      code: container.containerCode,
      containerType: container.containerType,
      status: container.status,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(eq(container.projectId, projectId))
    .orderBy(asc(container.containerCode));

  return rows
    .map((row) => ({ ...row, balance: Number(row.balance) }))
    .filter(
      (row) =>
        row.balance > 0 && row.status !== "dispatched" && row.status !== "in_transit",
    );
}

export async function listDestructionFacilities() {
  return db
    .select({
      id: destructionFacility.id,
      name: destructionFacility.facilityName,
      country: destructionFacility.country,
      permitReference: destructionFacility.permitReference,
      permitExpiry: destructionFacility.permitExpiry,
      dre: destructionFacility.dre,
      technology: destructionFacility.destructionTechnology,
    })
    .from(destructionFacility)
    .where(eq(destructionFacility.status, "active"))
    .orderBy(asc(destructionFacility.facilityName));
}

export async function listTransporters() {
  return db
    .select({ id: organisation.id, name: orgName })
    .from(organisation)
    .where(
      and(eq(organisation.organisationType, "transporter"), eq(organisation.status, "active")),
    );
}
