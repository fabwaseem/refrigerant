import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { ShipmentsTable, type ShipmentRow } from "./shipments-table";
import { requireDashboardContext } from "@/server/context";
import { listShipments } from "@/server/queries/shipments";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Shipments" };

/** Live data — dispatch and receipt weights are the pair that makes a shipment auditable. */
export default async function ShipmentsPage() {
  const { activeProject, role } = await requireDashboardContext();
  const shipments = await listShipments(activeProject.id);

  const rows: ShipmentRow[] = shipments.map((s) => ({
    reference: s.reference,
    destination: s.destination,
    transporter: s.transporter ?? "—",
    containers: s.containers,
    dispatched: s.dispatched,
    received: s.received,
    variance: s.variance,
    dispatchDate: s.dispatchDate,
    status: s.hasOpenException ? "Exception" : humanise(s.status),
  }));

  const inTransit = shipments.filter((s) => s.status === "in_transit");
  const onTheRoad = inTransit.reduce((sum, s) => sum + s.dispatched, 0);

  return (
    <Page>
      <PageHeader
        title="Shipments"
        meta={
          shipments.length === 0 ? (
            "No shipments created yet"
          ) : (
            <>
              {shipments.length} shipments
              {inTransit.length > 0
                ? ` · ${formatKg(onTheRoad)} kg in transit across ${inTransit.length} ${inTransit.length === 1 ? "load" : "loads"}`
                : " · nothing currently in transit"}
            </>
          )
        }
        actions={
          roleHasPermission(role, "shipment.create") ? (
            <LinkButton href="/dashboard/shipments/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              New shipment
            </LinkButton>
          ) : undefined
        }
      />
      <ShipmentsTable rows={rows} />
    </Page>
  );
}
