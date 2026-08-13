import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { MovementsTable, type MovementRow } from "./movements-table";
import { requireDashboardContext } from "@/server/context";
import { listMovements, totalRecordedLoss } from "@/server/queries/movements";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Movements" };

/** Live data — one row per posted event, not one per movement line. */
export default async function MovementsPage() {
  const { activeProject, role } = await requireDashboardContext();
  const [movements, loss] = await Promise.all([
    listMovements(activeProject.id),
    totalRecordedLoss(activeProject.id),
  ]);

  const rows: MovementRow[] = movements.map((m) => ({
    reference: m.reference,
    movementType: humanise(m.eventType),
    date: m.occurredAt,
    sources: m.sources,
    destination: m.destination,
    quantity: m.quantity,
    loss: m.loss,
    operator: m.operator,
    status: m.reconciled ? "Reconciled" : "Exception",
  }));

  return (
    <Page>
      <PageHeader
        title="Movements"
        meta={
          movements.length === 0 ? (
            "No movements posted yet"
          ) : (
            <>
              {movements.length} posted movement events · {formatKg(loss)} kg
              recorded loss across the project
            </>
          )
        }
        actions={
          roleHasPermission(role, "movement.create") ? (
            <LinkButton href="/dashboard/movements/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              New transfer
            </LinkButton>
          ) : undefined
        }
      />
      <MovementsTable rows={rows} />
    </Page>
  );
}
