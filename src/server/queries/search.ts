import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { container, recoveryEvent, sample, shipment, destructionEvent } from "@/db/schema";

/**
 * Global search index (UI/UX Spec §25).
 *
 * Assembled per request from the database rather than a search service — at pilot
 * scale a handful of indexed reads is cheaper than the operational cost of keeping a
 * separate index consistent with the ledger.
 */
export type SearchIndexEntry = {
  id: string;
  label: string;
  kind: string;
  detail: string;
  href: string;
};

export async function buildSearchIndex(projectId: string): Promise<SearchIndexEntry[]> {
  const [containers, recoveries, samples, shipments, destructions] = await Promise.all([
    db
      .select({
        id: container.id,
        code: container.containerCode,
        type: container.containerType,
        balance: sql<string>`container_balance(${container.id})`,
      })
      .from(container)
      .where(eq(container.projectId, projectId)),

    db
      .select({
        id: recoveryEvent.id,
        reference: recoveryEvent.recoveryReference,
        quantity: recoveryEvent.quantityRecovered,
        status: recoveryEvent.status,
      })
      .from(recoveryEvent)
      .where(eq(recoveryEvent.projectId, projectId))
      .limit(200),

    db
      .select({ id: sample.id, reference: sample.sampleReference, status: sample.status })
      .from(sample)
      .where(eq(sample.projectId, projectId)),

    db
      .select({
        id: shipment.id,
        reference: shipment.shipmentReference,
        status: shipment.status,
      })
      .from(shipment)
      .where(eq(shipment.projectId, projectId)),

    db
      .select({
        id: destructionEvent.id,
        reference: destructionEvent.destructionReference,
        status: destructionEvent.status,
      })
      .from(destructionEvent)
      .where(eq(destructionEvent.projectId, projectId)),
  ]);

  return [
    ...containers.map((c) => ({
      id: c.id,
      label: c.code,
      kind: "Containers",
      detail: `${c.type.replace(/_/g, " ")} · ${Number(c.balance).toFixed(1)} kg`,
      href: `/dashboard/containers/${c.code}`,
    })),
    ...recoveries.map((r) => ({
      id: r.id,
      label: r.reference,
      kind: "Recoveries",
      detail: `${Number(r.quantity).toFixed(1)} kg · ${r.status.replace(/_/g, " ")}`,
      href: `/dashboard/recoveries/${r.reference}`,
    })),
    ...samples.map((s) => ({
      id: s.id,
      label: s.reference,
      kind: "Samples",
      detail: s.status.replace(/_/g, " "),
      href: `/dashboard/samples/${s.reference}`,
    })),
    ...shipments.map((s) => ({
      id: s.id,
      label: s.reference,
      kind: "Shipments",
      detail: s.status.replace(/_/g, " "),
      href: `/dashboard/shipments/${s.reference}`,
    })),
    ...destructions.map((d) => ({
      id: d.id,
      label: d.reference,
      kind: "Destruction",
      detail: d.status.replace(/_/g, " "),
      href: `/dashboard/destruction/${d.reference}`,
    })),
  ];
}
