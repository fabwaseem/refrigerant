import type { Metadata } from "next";
import { Page, PageHeader, EmptyState } from "@/components/dashboard/page-shell";
import { SampleForm } from "./sample-form";
import { requireDashboardContext } from "@/server/context";
import { getSampleableContainers } from "@/server/queries/samples";
import { listLaboratories } from "@/server/sampling";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "Register sample" };

export default async function NewSamplePage() {
  const { activeProject, role } = await requireDashboardContext();

  if (!roleHasPermission(role, "sample.create")) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/samples"
          backLabel="Samples"
          title="Register sample"
        />
        <EmptyState
          title="You cannot register samples on this project"
          detail={`The "${role}" role does not hold the sample.create permission.`}
        />
      </Page>
    );
  }

  const [containers, laboratories] = await Promise.all([
    getSampleableContainers(activeProject.id),
    listLaboratories(),
  ]);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/samples"
        backLabel="Samples"
        title="Register sample"
        meta="Draw a sealed sample and start its chain of custody to the laboratory"
      />
      <SampleForm
        projectId={activeProject.id}
        containers={containers.map((c) => ({
          id: c.id,
          code: c.code,
          containerType: humanise(c.containerType),
          balance: c.balance,
        }))}
        laboratories={laboratories}
      />
    </Page>
  );
}
