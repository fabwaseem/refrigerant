import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { ContainersTable, type ContainerRow } from "./containers-table";
import { ContainerForm } from "./container-forms";
import { requireDashboardContext } from "@/server/context";
import { listContainers } from "@/server/queries/containers";
import { getFormOptions } from "@/server/queries/admin";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Containers" };

/** Live data — every balance here is derived from the movement ledger. */
export default async function ContainersPage() {
  const { activeProject, role } = await requireDashboardContext();
  const [containers, options] = await Promise.all([
    listContainers(activeProject.id),
    getFormOptions(activeProject.id),
  ]);

  const rows: ContainerRow[] = containers.map((c) => ({
    code: c.code,
    containerType: humanise(c.containerType),
    location: c.location,
    refrigerant: c.contents,
    balance: c.balance,
    capacity: c.capacity,
    status: humanise(c.status),
    labConfirmed: c.labConfirmed,
  }));

  const held = containers.reduce((sum, c) => sum + c.balance, 0);

  return (
    <Page>
      <PageHeader
        title="Containers"
        meta={
          containers.length === 0 ? (
            "No containers registered yet"
          ) : (
            <>
              {containers.length} registered containers · {formatKg(held)} kg
              currently held
            </>
          )
        }
        actions={
          <ContainerForm
            projectId={activeProject.id}
            organisations={options.organisations.map((o) => ({ id: o.id, name: o.name }))}
            sites={options.sites}
            canCreate={roleHasPermission(role, "container.create")}
          />
        }
      />
      <ContainersTable rows={rows} />
    </Page>
  );
}
