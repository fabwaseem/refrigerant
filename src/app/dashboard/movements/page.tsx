import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { MovementsTable, type MovementRow } from "./movements-table";
import { MOVEMENTS, TOTAL_RECORDED_LOSS, containerById } from "@/lib/data";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Movements" };

export default function MovementsPage() {
  const rows: MovementRow[] = [...MOVEMENTS]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .map((m) => ({
      reference: m.reference,
      movementType: m.movementType,
      date: m.occurredAt,
      sources: m.sources
        .map((s) => containerById.get(s.containerId)?.code ?? "—")
        .join(", "),
      destination:
        m.destinations
          .map((d) => containerById.get(d.containerId)?.code ?? "—")
          .join(", ") || "—",
      quantity: m.sources.reduce((a, s) => a + s.quantity, 0),
      loss: m.loss,
      operator: m.operator,
      status: m.status === "Posted" ? "Reconciled" : m.status,
    }));

  return (
    <Page>
      <PageHeader
        title="Movements"
        meta={
          <>
            {MOVEMENTS.length} posted movement events ·{" "}
            {formatKg(TOTAL_RECORDED_LOSS)} kg recorded loss across the period
          </>
        }
        actions={
          <LinkButton href="/dashboard/movements/new">
            <Plus className="size-3.5" strokeWidth={1.75} />
            New transfer
          </LinkButton>
        }
      />
      <MovementsTable rows={rows} />
    </Page>
  );
}
