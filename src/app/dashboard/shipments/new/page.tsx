import type { Metadata } from "next";
import { Page, PageHeader, EmptyState } from "@/components/dashboard/page-shell";
import { ShipmentForm } from "./shipment-form";
import { requireDashboardContext } from "@/server/context";
import {
  getShippableContainers,
  listDestructionFacilities,
  listTransporters,
} from "@/server/queries/shipments";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "New shipment" };

export default async function NewShipmentPage() {
  const { activeProject, role } = await requireDashboardContext();

  if (!roleHasPermission(role, "shipment.create")) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/shipments"
          backLabel="Shipments"
          title="New shipment"
        />
        <EmptyState
          title="You cannot create shipments on this project"
          detail={`The "${role}" role does not hold the shipment.create permission.`}
        />
      </Page>
    );
  }

  const [containers, facilities, transporters] = await Promise.all([
    getShippableContainers(activeProject.id),
    listDestructionFacilities(),
    listTransporters(),
  ]);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/shipments"
        backLabel="Shipments"
        title="New shipment"
        meta="Consign containers to a destruction facility"
      />
      <ShipmentForm
        projectId={activeProject.id}
        containers={containers.map((c) => ({
          id: c.id,
          code: c.code,
          containerType: humanise(c.containerType),
          balance: c.balance,
        }))}
        facilities={facilities.map((f) => ({
          id: f.id,
          name: f.name,
          country: f.country,
          permitReference: f.permitReference,
          permitExpiry: f.permitExpiry,
          technology: f.technology,
        }))}
        transporters={transporters}
      />
    </Page>
  );
}
