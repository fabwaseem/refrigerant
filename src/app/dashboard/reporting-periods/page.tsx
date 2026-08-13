import type { Metadata } from "next";
import Link from "next/link";
import { Check, Lock, TriangleAlert } from "lucide-react";
import { Page, PageHeader, Panel, Field, FieldGrid } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { CURRENT_PERIOD, PROJECT, REPORTING_PERIODS, readinessScore } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reporting Periods" };

export default function ReportingPeriodsPage() {
  const readiness = readinessScore();
  const canLock = readiness.blockers === 0;

  return (
    <Page>
      <PageHeader
        title="Reporting periods"
        meta={`${PROJECT.methodology} v${PROJECT.methodologyVersion} · ${PROJECT.timezone}`}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Current period" bodyClassName="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[20px] font-medium tracking-tight">
                  {formatDate(CURRENT_PERIOD.periodStart)} –{" "}
                  {formatDate(CURRENT_PERIOD.periodEnd)}
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Verification readiness
                </p>
              </div>
              <StatusBadge status={CURRENT_PERIOD.status} />
            </div>

            <div className="mt-5 flex items-center gap-5">
              <span className="font-mono text-[40px] leading-none tracking-tight tabular-nums">
                {readiness.percent}
                <span className="text-[20px] text-muted-foreground">%</span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex h-2 gap-1">
                  {readiness.checks.map((check) => (
                    <span
                      key={check.label}
                      className={cn(
                        "flex-1 rounded-full",
                        check.state === "pass"
                          ? "bg-success"
                          : check.blocking
                            ? "bg-critical"
                            : "bg-warning",
                      )}
                    />
                  ))}
                </div>
                <p className="mt-2 text-[12px] text-muted-foreground">
                  {readiness.passed} of {readiness.total} checks passing
                </p>
              </div>
            </div>
          </Panel>

          {/* Readiness checklist — spec §23 */}
          <Panel title="Readiness checklist" bodyClassName="p-0">
            <ul className="divide-y">
              {readiness.checks.map((check) => (
                <li key={check.label}>
                  <Link
                    href={check.href}
                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
                  >
                    {check.state === "pass" ? (
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-success"
                        strokeWidth={2}
                      />
                    ) : (
                      <TriangleAlert
                        className={cn(
                          "mt-0.5 size-4 shrink-0",
                          check.blocking ? "text-critical" : "text-warning",
                        )}
                        strokeWidth={1.75}
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[13px] font-medium">{check.label}</span>
                        {check.state === "fail" && check.blocking ? (
                          <span className="rounded bg-critical-muted px-1.5 py-px font-mono text-[9px] tracking-wide text-critical-foreground uppercase dark:text-critical">
                            Blocking
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">
                        {check.detail}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Actions" bodyClassName="p-5">
            <Button
              variant="outline"
              className="h-10 w-full text-[13px]"
              nativeButton
            >
              Run readiness check
            </Button>

            <div className="mt-3">
              <Button
                className="h-10 w-full gap-2 text-[13px]"
                disabled={!canLock}
                nativeButton
              >
                <Lock className="size-3.5" strokeWidth={1.75} />
                Lock reporting period
              </Button>
              {!canLock ? (
                <p className="mt-2 flex items-start gap-1.5 text-[12px] text-critical">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                  {readiness.blockers} blocking{" "}
                  {readiness.blockers === 1 ? "issue" : "issues"} must be resolved
                  before this period can be locked.
                </p>
              ) : (
                <p className="mt-2 text-[12px] text-success">
                  All blocking checks pass. Locking freezes the period against
                  further edits.
                </p>
              )}
            </div>

            <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Locking is deliberately unavailable while blocking issues remain. A
              period that can be locked with unresolved discrepancies is a period a
              verifier cannot trust.
            </p>
          </Panel>

          <Panel title="Project" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Project code" mono>
                {PROJECT.code}
              </Field>
              <Field label="Status">{PROJECT.status}</Field>
              <Field label="Methodology" className="col-span-2">
                {PROJECT.methodology} v{PROJECT.methodologyVersion}
              </Field>
              <Field label="Country">{PROJECT.country}</Field>
              <Field label="Timezone">{PROJECT.timezone}</Field>
              <Field label="Project manager" className="col-span-2">
                {PROJECT.manager}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="All periods" bodyClassName="p-0">
            <ul className="divide-y">
              {REPORTING_PERIODS.map((period) => (
                <li key={period.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px]">
                      {formatDate(period.periodStart)} – {formatDate(period.periodEnd)}
                    </span>
                    <StatusBadge status={period.status} />
                  </div>
                  {period.lockedAt ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Locked {formatDateTime(period.lockedAt)} by {period.lockedBy}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
