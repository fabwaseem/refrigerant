import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import {
  RecoveryWizard,
  type CylinderOption,
  type EquipmentOption,
  type SiteOption,
} from "./recovery-wizard";
import {
  COLLECTION_POINTS,
  CONTAINERS,
  EQUIPMENT,
  containerBalance,
} from "@/lib/data";

export const metadata: Metadata = { title: "New recovery" };

export default function NewRecoveryPage() {
  const sites: SiteOption[] = COLLECTION_POINTS.map((site, i) => ({
    id: site.id,
    name: site.name,
    reference: site.reference,
    address: site.address,
    // Stand-in for the device's GPS distance calculation.
    distanceKm: [0.4, 2.1, 8.7, 12.3, 24.6][i] ?? 30,
  }));

  const equipment: EquipmentOption[] = EQUIPMENT.map((item) => ({
    id: item.id,
    reference: item.reference,
    label: `${item.manufacturer} ${item.equipmentType}`,
    serial: item.serial,
    refrigerant: item.nameplateRefrigerant,
    charge: item.nameplateCharge,
    siteId: item.collectionPointId,
  }));

  const cylinders: CylinderOption[] = CONTAINERS.filter(
    (c) => c.containerType !== "Aggregation tank",
  )
    .map((c) => ({
      id: c.id,
      code: c.code,
      containerType: c.containerType,
      balance: containerBalance(c.id),
      capacity: c.capacity,
    }))
    .filter((c) => c.balance < c.capacity)
    .slice(0, 6);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/recoveries"
        backLabel="Recoveries"
        title="New recovery"
        meta="Guided capture — designed for a phone in the field"
      />
      <RecoveryWizard
        sites={sites}
        equipment={equipment}
        cylinders={cylinders}
        technicianName="Ahmed Khan"
      />
    </Page>
  );
}
