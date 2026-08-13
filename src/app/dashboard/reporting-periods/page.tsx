import type { Metadata } from "next";
import Link from "next/link";
import { Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { PeriodActions } from "./period-actions";
import { requireDashboardContext } from "@/server/context";
import { listPeriods } from "@/server/queries/periods";
import { periodReadiness } from "@/server/mass-balance";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reporting periods" };

/** Live data — W10, period close. */
export default async function ReportingPeriodsPage() {
  const { activeProject, role } = await requireDashboardContext();

  const [periods, readiness] = await Promise.all([
    listPeriods(activeProject.id),
    periodReadiness(activeProject.id),
  ]);

  const canLock = roleHasPermission(role, "period.lock");
  const canUnlock = roleHasPermission(role, "period.unlock");

  return (
    <Page>
      <PageHeader
        title="Reporting periods"
        meta={
          periods.length === 0 ? (
            "No reporting periods defined yet"
          ) : (
            <>
              {periods.length} periods ·{" "}
              {readiness.blockers === 0
                ? "nothing is blocking a lock"
                : `${readiness.blockers} blocking ${readiness.blockers === 1 ? "check" : "checks"}`}
            </>
          )
        }
      />

      {/* ---------------- Readiness ---------------- */}
      <Panel
        title="Readiness"
        bodyClassName="p-0"
        className="mb-4"
        action={
          <Link
            href="/dashboard/mass-balance"
            className="text-[12px] text-muted-foreground underline-offset-4 hover:underline"
          >
            Mass balance
          </Link>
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
                    {check.state === "fail" && !check.blocking ? (
                      <span className="rounded bg-muted px-1 py-px font-mono text-[9px] tracking-wide text-muted-foreground uppercase">
                        advisory
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                    {check.detail}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {/* ---------------- Periods ---------------- */}
      {periods.length === 0 ? (
        <Panel bodyClassName="p-4">
          <EmptyState
            title="No reporting periods"
            detail="A project needs at least one reporting period before material can be attributed to it."
          />
        </Panel>
      ) : (
        <div className="flex flex-col gap-4">
          {periods.map((period) => (
            <Panel
              key={period.id}
              title={`${formatDate(period.periodStart)} – ${formatDate(period.periodEnd)}`}
              bodyClassName="p-0"
              action={<StatusBadge status={humanise(period.status)} />}
            >
              <table className="w-full text-[13px]">
                <tbody>
                  <MovementRow label="Opening balance" value={period.opening} />
                  <MovementRow label="Recovered" value={period.recovered} indent />
                  <MovementRow label="Destroyed" value={period.destroyed} indent />
                  <MovementRow label="Losses" value={period.losses} indent />
                </tbody>
                <tfoot>
                  <tr className="border-t-2">
                    <td className="px-4 py-3 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                      Closing balance
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums">
                      {formatKg(period.closing)}
                      <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                        kg
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>

              <div className="flex flex-wrap items-start justify-between gap-3 border-t px-4 py-3">
                <div className="min-w-0 text-[11px] leading-relaxed text-muted-foreground">
                  {period.reconciles ? (
                    "Opening plus inflows minus outflows equals the closing balance, exactly."
                  ) : (
                    <span className="text-critical">
                      This period&rsquo;s movements do not reconcile to its closing
                      balance — a system defect, not an operational discrepancy.
                    </span>
                  )}
                  {period.lockedAt ? (
                    <span className="mt-1 block">
                      Locked {formatDateTime(period.lockedAt)}
                      {period.lockedByName ? ` by ${period.lockedByName}` : ""}
                    </span>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  <PeriodActions
                    periodId={period.id}
                    status={period.status}
                    canLock={canLock}
                    canUnlock={canUnlock}
                  />
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </Page>
  );
}

function MovementRow({
  label,
  value,
  indent,
}: {
  label: string;
  value: number;
  indent?: boolean;
}) {
  return (
    <tr className="border-b">
      <td className={cn("px-4 py-2.5", indent && "pl-8 text-muted-foreground")}>
        {label}
      </td>
      <td className="px-4 py-2.5 text-right font-mono text-[13px] tabular-nums">
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </td>
    </tr>
  );
}
