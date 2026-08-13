import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { RecoveriesTable, type RecoveryRow } from "./recoveries-table";
import { requireDashboardContext } from "@/server/context";
import { listRecoveries } from "@/server/queries/recoveries";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Recoveries" };

/** Live data — nothing on this page comes from the seeded module any more. */
export default async function RecoveriesPage() {
  const { activeProject, role } = await requireDashboardContext();
  const records = await listRecoveries(activeProject.id);

  const rows: RecoveryRow[] = records.map((r) => ({
    reference: r.reference,
    date: r.recoveredAt,
    site: r.site,
    technician: r.technician,
    refrigerant: r.refrigerant,
    quantity: Number(r.quantity),
    container: r.container,
    status: humanise(r.status),
    /* Both photographs plus the signed declaration. Anything less and the record
       cannot be accepted (REQ-20/22). */
    evidenceComplete: r.evidenceCount >= 2 && r.hasAttestation,
    hasException: false,
  }));

  const posted = records.filter((r) => r.status === "accepted");
  const total = posted.reduce((sum, r) => sum + Number(r.quantity), 0);

  return (
    <Page>
      <PageHeader
        title="Recoveries"
        meta={
          records.length === 0 ? (
            "No recovery events recorded yet"
          ) : (
            <>
              {records.length} events · {formatKg(total)} kg accepted into the ledger
              {records.length !== posted.length
                ? ` · ${records.length - posted.length} not yet accepted`
                : ""}
            </>
          )
        }
        actions={
          roleHasPermission(role, "recovery.create") ? (
            <LinkButton href="/dashboard/recoveries/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              New recovery
            </LinkButton>
          ) : undefined
        }
      />
      <RecoveriesTable rows={rows} />
    </Page>
  );
}
