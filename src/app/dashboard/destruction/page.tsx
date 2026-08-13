import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { DestructionsTable, type DestructionRow } from "./destructions-table";
import { requireDashboardContext } from "@/server/context";
import { listDestructions } from "@/server/queries/destruction";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Destruction" };

/** Live data — the only place refrigerant leaves the system for good. */
export default async function DestructionPage() {
  const { activeProject, role } = await requireDashboardContext();
  const events = await listDestructions(activeProject.id);

  const rows: DestructionRow[] = events.map((e) => ({
    reference: e.reference,
    facility: e.facility,
    batch: e.batchReference ?? "—",
    date: e.destructionDate,
    feed: e.feed,
    eligible: e.eligible,
    destroyed: e.destroyed,
    status: humanise(e.status),
    certificate: e.certificateReference ?? "—",
  }));

  /* Only settled events count towards the headline: a draft is a claim. */
  const settled = events.filter(
    (e) => e.status === "approved" || e.status === "locked",
  );
  const destroyed = settled.reduce((sum, e) => sum + e.destroyed, 0);

  return (
    <Page>
      <PageHeader
        title="Destruction"
        meta={
          events.length === 0 ? (
            "No destruction events recorded yet"
          ) : (
            <>
              {events.length} events · {formatKg(destroyed)} kg destroyed under approved
              certificates
              {events.length !== settled.length
                ? ` · ${events.length - settled.length} not yet approved`
                : ""}
            </>
          )
        }
        actions={
          roleHasPermission(role, "destruction.create") ? (
            <LinkButton href="/dashboard/destruction/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              New destruction
            </LinkButton>
          ) : undefined
        }
      />
      <DestructionsTable rows={rows} />
    </Page>
  );
}
