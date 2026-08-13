import type { Metadata } from "next";
import Link from "next/link";
import { Check, TriangleAlert } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { MaterialFlow } from "@/components/dashboard/material-flow";
import { Quantity } from "@/components/quantity";
import {
  CONTAINERS,
  MOVEMENTS,
  PROJECT,
  TOTAL_DESTROYED,
  TOTAL_RECORDED_LOSS,
  TOTAL_RECOVERED,
  containerBalance,
  materialFlow,
} from "@/lib/data";
import { formatDate, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Mass Balance" };

export default function MassBalancePage() {
  const held = CONTAINERS.reduce(
    (a, c) => a + Math.max(containerBalance(c.id), 0),
    0,
  );
  const fedToDestruction = MOVEMENTS.filter(
    (m) => m.movementType === "Destruction feed",
  ).reduce((a, m) => a + m.sources.reduce((b, s) => b + s.quantity, 0), 0);

  const accounted = held + fedToDestruction + TOTAL_RECORDED_LOSS;
  const unaccounted = Math.round((TOTAL_RECOVERED - accounted) * 10) / 10;
  const reconciled = Math.abs(unaccounted) < 0.15;

  const lossEvents = MOVEMENTS.filter((m) => m.loss > 0);

  const containersWithBalance = CONTAINERS.map((c) => ({
    container: c,
    balance: containerBalance(c.id),
  }))
    .filter((r) => r.balance > 0)
    .sort((a, b) => b.balance - a.balance);

  return (
    <Page>
      <PageHeader
        title="Mass balance"
        meta="Opening + inflows − outflows − destruction − losses = closing. Computed from the movement ledger."
      />

      {/* ---------------- Project-level reconciliation ---------------- */}
      <Panel title="Project reconciliation" className="mb-4" bodyClassName="p-5">
        <dl className="space-y-0">
          <BalanceRow label="Total recovered" value={TOTAL_RECOVERED} emphasis />
          <BalanceRow label="Held in containers" value={held} sign="−" />
          <BalanceRow label="Fed to destruction" value={fedToDestruction} sign="−" />
          <BalanceRow
            label="Recorded and approved losses"
            value={TOTAL_RECORDED_LOSS}
            sign="−"
            warn
          />
        </dl>

        <div
          className={cn(
            "mt-4 flex items-center justify-between border-t-2 pt-4",
            reconciled ? "text-success" : "text-critical",
          )}
        >
          <span className="flex items-center gap-2 text-[14px] font-medium">
            {reconciled ? (
              <Check className="size-4" strokeWidth={2} />
            ) : (
              <TriangleAlert className="size-4" strokeWidth={1.75} />
            )}
            {reconciled ? "Fully accounted for" : "Unaccounted"}
          </span>
          <span className="font-mono text-[20px] font-medium tabular-nums">
            {formatKg(Math.abs(unaccounted))}
            <span className="ml-1 text-[12px] font-normal opacity-70">kg</span>
          </span>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Every kilogram recovered is either still held in a container, has been fed
          to a destruction batch, or has been explicitly written off as a recorded
          loss. Anything left over is unexplained and blocks verification.
        </p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel title="Material flow" className="lg:col-span-5" bodyClassName="p-5">
          <MaterialFlow stages={materialFlow()} />
        </Panel>

        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Losses — spec requires these be visible, never absorbed */}
          <Panel
            title="Recorded losses"
            bodyClassName="p-0"
            action={
              <span className="font-mono text-[12px] text-warning tabular-nums">
                {formatKg(TOTAL_RECORDED_LOSS)} kg total
              </span>
            }
          >
            <ul className="divide-y">
              {lossEvents.map((movement) => (
                <li key={movement.id}>
                  <Link
                    href={`/dashboard/movements/${movement.reference}`}
                    className="flex items-start justify-between gap-4 px-4 py-3 transition-colors hover:bg-accent/50"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-[12px]">
                          {movement.reference}
                        </span>
                        <span className="text-[13px]">{movement.movementType}</span>
                      </span>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">
                        {movement.notes ??
                          `${movement.operator} · ${formatDate(movement.occurredAt)}`}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[13px] text-warning tabular-nums">
                      {formatKg(movement.loss)} kg
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          {/* Balance by container */}
          <Panel
            title="Balance by container"
            bodyClassName="p-0"
            action={
              <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                {formatKg(held)} kg held
              </span>
            }
          >
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b">
                    {["Container", "Type", "Balance", "Capacity"].map((h, i) => (
                      <th
                        key={h}
                        className={cn(
                          "px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase",
                          i >= 2 ? "text-right" : "text-left",
                        )}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {containersWithBalance.map(({ container, balance }) => (
                    <tr key={container.id} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/dashboard/containers/${container.code}`}
                          className="font-mono text-[12px] underline-offset-4 hover:underline"
                        >
                          {container.code}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {container.containerType}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Quantity value={balance} className="font-mono text-[12px]" />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] text-muted-foreground tabular-nums">
                        {container.capacity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Configured tolerances" bodyClassName="p-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
              {[
                ["Receipt", `${PROJECT.tolerances.receiptKg} kg`],
                ["Transfer", `${PROJECT.tolerances.transferKg} kg`],
                ["Shipment", `${PROJECT.tolerances.shipmentPercent}%`],
                ["Composition", `±${PROJECT.tolerances.compositionPercent}%`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    {label}
                  </dt>
                  <dd className="mt-1 font-mono text-[15px] tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Tolerances are project configuration rather than hard-coded rules, so
              they can differ by methodology version, country or project without a
              code change.
            </p>
          </Panel>
        </div>
      </div>

      <p className="mt-6 text-[11px] text-muted-foreground">
        Destroyed quantity to date: {formatKg(TOTAL_DESTROYED)} kg.
      </p>
    </Page>
  );
}

function BalanceRow({
  label,
  value,
  sign,
  emphasis,
  warn,
}: {
  label: string;
  value: number;
  sign?: string;
  emphasis?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2.5 last:border-b-0">
      <dt
        className={cn(
          "text-[13px]",
          emphasis ? "font-medium" : "text-muted-foreground",
        )}
      >
        {sign ? <span className="mr-1.5 text-muted-foreground">{sign}</span> : null}
        {label}
      </dt>
      <dd
        className={cn(
          "font-mono tabular-nums",
          emphasis ? "text-[16px] font-medium" : "text-[14px]",
          warn && value > 0 && "text-warning",
        )}
      >
        {formatKg(value)}
        <span className="ml-1 text-[11px] font-normal text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}
