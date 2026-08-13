import type { Metadata } from "next";
import { Page, PageHeader, EmptyState } from "@/components/dashboard/page-shell";
import { DestructionForm } from "./destruction-form";
import { requireDashboardContext } from "@/server/context";
import { getDestructionFeedCandidates } from "@/server/destruction";
import { getAcceptedAnalyses, getReceivedShipments } from "@/server/queries/destruction";
import { listDestructionFacilities } from "@/server/queries/shipments";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "New destruction event" };

export default async function NewDestructionPage() {
  const { activeProject, role } = await requireDashboardContext();

  if (!roleHasPermission(role, "destruction.create")) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/destruction"
          backLabel="Destruction"
          title="New destruction event"
        />
        <EmptyState
          title="You cannot create destruction events on this project"
          detail={`The "${role}" role does not hold the destruction.create permission.`}
        />
      </Page>
    );
  }

  const [containers, facilities, analyses, shipments] = await Promise.all([
    getDestructionFeedCandidates(activeProject.id),
    listDestructionFacilities(),
    getAcceptedAnalyses(activeProject.id),
    getReceivedShipments(activeProject.id),
  ]);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/destruction"
        backLabel="Destruction"
        title="New destruction event"
        meta="Feed containers into a destruction batch and establish its eligible mass"
      />
      <DestructionForm
        projectId={activeProject.id}
        containers={containers.map((c) => ({
          id: c.id,
          code: c.code,
          containerType: humanise(c.containerType),
          balance: c.balance,
          shipmentReference: c.shipmentReference,
        }))}
        facilities={facilities.map((f) => ({
          id: f.id,
          name: f.name,
          permitReference: f.permitReference,
          permitExpiry: f.permitExpiry,
          dre: f.dre,
          technology: f.technology,
        }))}
        analyses={analyses.map((a) => ({
          id: a.id,
          sampleReference: a.sampleReference,
          effectiveGwp: Number(a.effectiveGwp ?? 0),
          eligibleMassPercent: Number(a.eligibleMassPercent ?? 0),
        }))}
        shipments={shipments.map((s) => ({
          id: s.id,
          reference: s.reference,
          facilityId: s.facilityId,
        }))}
      />
    </Page>
  );
}
