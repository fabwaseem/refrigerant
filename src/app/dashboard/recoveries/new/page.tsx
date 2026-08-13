import type { Metadata } from "next";
import { Page, PageHeader, EmptyState, Panel } from "@/components/dashboard/page-shell";
import {
  RecoveryWizard,
  type CylinderOption,
  type EquipmentOption,
  type SiteOption,
} from "./recovery-wizard";
import { requireDashboardContext } from "@/server/context";
import { getRecoveryFormOptions } from "@/server/queries/recoveries";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "New recovery" };

/** Live data — the wizard now creates a real draft rather than simulating one. */
export default async function NewRecoveryPage() {
  const { activeProject, role, user } = await requireDashboardContext();

  if (!roleHasPermission(role, "recovery.create")) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/recoveries"
          backLabel="Recoveries"
          title="New recovery"
        />
        <EmptyState
          title="You cannot record recoveries on this project"
          detail={`The "${role}" role does not hold the recovery.create permission.`}
        />
      </Page>
    );
  }

  const options = await getRecoveryFormOptions(activeProject.id);

  const missing = [
    options.sites.length === 0 ? "a collection point" : null,
    options.equipment.length === 0 ? "an equipment asset" : null,
    options.containers.length === 0 ? "a container" : null,
    options.technicians.length === 0 ? "a technician" : null,
  ].filter(Boolean) as string[];

  if (missing.length > 0) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/recoveries"
          backLabel="Recoveries"
          title="New recovery"
        />
        <Panel bodyClassName="p-4">
          <EmptyState
            title="Master data is missing"
            detail={`A recovery names the site, the asset, the person and the cylinder it went into. This project still needs ${missing.join(", ")} — add them on the Locations and Containers screens first.`}
          />
        </Panel>
      </Page>
    );
  }

  const sites: SiteOption[] = options.sites.map((site) => ({
    id: site.id,
    name: site.name,
    reference: site.siteReference,
    address: site.address ?? "",
    /* Real GPS distance needs the device's position, which a server render does not
       have. Shown as unknown rather than invented. */
    distanceKm: 0,
  }));

  const equipment: EquipmentOption[] = options.equipment.map((item) => ({
    id: item.id,
    reference: item.equipmentReference,
    label: [item.manufacturer, item.equipmentType].filter(Boolean).join(" "),
    serial: item.serialNumber ?? "—",
    refrigerant:
      options.refrigerants.find((r) => r.id === item.nameplateRefrigerantId)
        ?.refrigerantCode ?? "—",
    refrigerantId: item.nameplateRefrigerantId,
    charge: Number(item.nameplateCharge ?? 0),
    siteId: item.collectionPointId,
  }));

  const cylinders: CylinderOption[] = options.containers
    .filter((c) => c.containerType !== "aggregation_tank" && c.status !== "closed")
    .map((c) => ({
      id: c.id,
      code: c.code,
      containerType: humanise(c.containerType),
      balance: Number(c.balance),
      capacity: Number(c.capacity),
    }))
    .filter((c) => c.balance < c.capacity);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/recoveries"
        backLabel="Recoveries"
        title="New recovery"
        meta="Guided capture — designed for a phone in the field"
      />
      <RecoveryWizard
        projectId={activeProject.id}
        sites={sites}
        equipment={equipment}
        cylinders={cylinders}
        technicians={options.technicians.map((t) => ({ id: t.id, name: t.fullName }))}
        technicianName={user.name}
      />
    </Page>
  );
}
