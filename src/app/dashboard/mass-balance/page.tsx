import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { SeverityBadge, StatusBadge } from "@/components/status-badge";
import { requireDashboardContext } from "@/server/context";
import {
  discrepancySummary,
  periodMovement,
  periodReadiness,
  projectMassBalance,
} from "@/server/mass-balance";
import { getActivePeriod } from "@/server/queries/periods";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Mass balance" };

/**
 * Live data.
 *
 * Two kinds of number live on this page and the layout keeps them apart on purpose:
 * the conservation identity, where anything but zero is a software defect, and the
 * discrepancy checks, where a non-zero result is expected and operationally
 * meaningful (LINEAGE_AND_MASS_BALANCE_SPEC §4.1 vs §4.3).
 */
export default async function MassBalancePage() {
  const { activeProject } = await requireDashboardContext();

  const [statement, discrepancies, readiness, period] = await Promise.all([
    projectMassBalance(activeProject.id),
    discrepancySummary(activeProject.id),
    periodReadiness(activeProject.id),
    getActivePeriod(activeProject.id),
  ]);

  const movement = period
    ? await periodMovement(activeProject.id, period.periodStart, period.periodEnd)
    : null;

  const open = discrepancies.filter((d) => d.status !== "resolved");

  return (
    <Page>
      <PageHeader
        title="Mass balance"
        meta={
          period ? (
            <>
              Reporting period {formatDate(period.periodStart)} –{" "}
              {formatDate(period.periodEnd)} · {humanise(period.status)}
            </>
          ) : (
            "No open reporting period"
          )
        }
      />

      {/* ---------------- §4.1 conservation ---------------- */}
      <div
        className={cn(
          "mb-4 flex items-start gap-3 rounded-xl border px-4 py-3",
          statement.reconciles
            ? "border-success/30 bg-success-muted"
            : "border-critical/30 bg-critical-muted",
        )}
      >
        {statement.reconciles ? (
          <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} />
        ) : (
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-critical" strokeWidth={1.5} />
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[13px] font-medium",
              statement.reconciles
                ? "text-success-foreground dark:text-success"
                : "text-critical-foreground dark:text-critical",
            )}
          >
            {statement.reconciles
              ? "Conservation holds exactly"
              : `${statement.unaccounted} kg cannot be accounted for`}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {statement.reconciles
              ? "Recovered mass equals held plus destroyed plus losses, to the gram."
              : "This is a system defect, not an operational discrepancy — physical losses are already recorded on the right-hand side."}
          </p>
        </div>
      </div>

      <Panel title="Project conservation" bodyClassName="p-0">
        <table className="w-full text-[13px]">
          <tbody>
            <BalanceRow label="Recovered into the system" value={statement.recovered} />
            <tr className="border-b">
              <td
                colSpan={2}
                className="px-4 py-1.5 text-[11px] tracking-[0.06em] text-muted-foreground uppercase"
              >
                accounted for by
              </td>
            </tr>
            <BalanceRow label="Held in containers" value={statement.held} indent />
            <BalanceRow label="Destroyed" value={statement.destroyed} indent />
            <BalanceRow
              label="Other outflows — samples, shortfalls, leakage"
              value={statement.otherOutflows}
              indent
            />
            <BalanceRow label="Recorded losses" value={statement.losses} indent />
          </tbody>
          <tfoot>
            <tr className="border-t-2">
              <td className="px-4 py-3 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                Unaccounted
              </td>
              <td
                className={cn(
                  "px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums",
                  statement.reconciles ? "text-success" : "text-critical",
                )}
              >
                {statement.unaccounted}
                <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                  kg
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </Panel>

      {/* ---------------- §4.2 period movement ---------------- */}
      {movement ? (
        <Panel title="Period movement" bodyClassName="p-0" className="mt-4">
          <table className="w-full text-[13px]">
            <tbody>
              <BalanceRow label="Opening balance" value={movement.opening} />
              <BalanceRow label="Recovered in period" value={movement.recovered} indent />
              <BalanceRow label="Destroyed in period" value={movement.destroyed} indent />
              <BalanceRow label="Other outflows" value={movement.otherOutflows} indent />
              <BalanceRow label="Losses" value={movement.losses} indent />
            </tbody>
            <tfoot>
              <tr className="border-t-2">
                <td className="px-4 py-3 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                  Closing balance
                </td>
                <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums">
                  {movement.closing}
                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                    kg
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
            The opening balance is recomputed from the ledger as of the period start, not
            stored. A stored figure would be a second source of truth, and it would drift
            the first time a back-dated correction landed.
          </p>
        </Panel>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* ---------------- §4.3 discrepancies ---------------- */}
        <div className="lg:col-span-7">
          <Panel
            title="Discrepancy checks"
            bodyClassName="p-0"
            action={
              <Link
                href="/dashboard/exceptions"
                className="text-[12px] text-muted-foreground underline-offset-4 hover:underline"
              >
                All exceptions
              </Link>
            }
          >
            {open.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="Every measurement agrees within tolerance"
                  detail="These checks compare two independent measurements of the same physical quantity. Unlike the identity above, a non-zero result here is expected and operationally meaningful."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {open.map((row) => (
                  <li key={row.reference}>
                    <Link
                      href={`/dashboard/exceptions/${row.reference}`}
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-[13px] font-medium">{row.check}</span>
                          <SeverityBadge severity={humanise(row.severity)} />
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {row.reference}
                          </span>
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
                          {row.entityLabel} · {formatDateTime(row.detectedAt.toISOString())}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[13px] tabular-nums">
                        {row.variance}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* ---------------- Readiness ---------------- */}
        <div className="lg:col-span-5">
          <Panel
            title="Period readiness"
            bodyClassName="p-0"
            action={
              <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                {readiness.passed}/{readiness.total}
              </span>
            }
          >
            <ul className="divide-y">
              {readiness.checks.map((check) => (
                <li key={check.label}>
                  <Link
                    href={check.href}
                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
                  >
                    <span className="mt-0.5 shrink-0">
                      {check.state === "pass" ? (
                        <Check className="size-4 text-success" strokeWidth={2} />
                      ) : (
                        <TriangleAlert
                          className={cn(
                            "size-4",
                            check.blocking ? "text-critical" : "text-warning",
                          )}
                          strokeWidth={1.75}
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2 text-[13px] font-medium">
                        {check.label}
                        {check.state === "fail" && check.blocking ? (
                          <span className="rounded bg-critical-muted px-1 py-px font-mono text-[9px] tracking-wide text-critical uppercase">
                            blocks lock
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                        {check.detail}
                      </span>
                    </span>
                    <ArrowRight
                      className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={1.5}
                    />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-[12px] text-muted-foreground">
                {readiness.blockers === 0
                  ? "Nothing is blocking a period lock"
                  : `${readiness.blockers} blocking ${readiness.blockers === 1 ? "check" : "checks"}`}
              </span>
              <StatusBadge
                status={readiness.blockers === 0 ? "Approved" : "Blocked"}
                dot={false}
              />
            </div>
          </Panel>
        </div>
      </div>
    </Page>
  );
}

function BalanceRow({
  label,
  value,
  indent,
}: {
  label: string;
  value: string;
  indent?: boolean;
}) {
  return (
    <tr className="border-b">
      <td className={cn("px-4 py-2.5", indent && "pl-8 text-muted-foreground")}>
        {label}
      </td>
      <td className="px-4 py-2.5 text-right font-mono text-[13px] tabular-nums">
        {formatKg(Number(value))}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </td>
    </tr>
  );
}
