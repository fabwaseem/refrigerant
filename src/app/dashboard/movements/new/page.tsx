import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Page, PageHeader, EmptyState } from "@/components/dashboard/page-shell";
import { TransferBuilder } from "./transfer-builder";
import { db } from "@/db";
import { projectConfig } from "@/db/schema";
import { requireDashboardContext } from "@/server/context";
import { getContainerOptions } from "@/server/queries/containers";
import { roleHasPermission } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "New transfer" };

export default async function NewTransferPage() {
  const { activeProject, role } = await requireDashboardContext();

  /* Hiding the button elsewhere is presentation; this stops the page being reached
     by URL. The action checks again — a form is not a permission boundary. */
  if (!roleHasPermission(role, "movement.create")) {
    return (
      <Page>
        <PageHeader
          backHref="/dashboard/movements"
          backLabel="Movements"
          title="New transfer"
        />
        <EmptyState
          title="You cannot post movements on this project"
          detail={`The "${role}" role does not hold the movement.create permission. A project administrator can grant it.`}
        />
      </Page>
    );
  }

  const [containers, config] = await Promise.all([
    getContainerOptions(activeProject.id),
    db
      .select({ tolerance: projectConfig.toleranceTransferKg })
      .from(projectConfig)
      .where(eq(projectConfig.projectId, activeProject.id))
      .limit(1),
  ]);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/movements"
        backLabel="Movements"
        title="New transfer"
        meta="Consolidate or move refrigerant between containers"
      />
      <TransferBuilder
        projectId={activeProject.id}
        containers={containers}
        transferTolerance={Number(config[0]?.tolerance ?? "0.300")}
      />
    </Page>
  );
}
