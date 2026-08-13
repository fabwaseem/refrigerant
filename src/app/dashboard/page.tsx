import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ArrowLeftRight, ArrowRight, Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  LinkButton,
  Metric,
  MetricRow,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { requireDashboardContext } from "@/server/context";
import { projectOverview } from "@/server/queries/overview";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

/** Live data. Every figure is derived from the same queries the detail screens use. */
export default async function DashboardPage() {
  const { activeProject, role } = await requireDashboardContext();
  const overview = await projectOverview(activeProject.id);

  const { balance, readiness, counts, period } = overview;

  return (
    <Page>
      <PageHeader
        title={activeProject.projectName}
        meta={
          period ? (
            <>
              {activeProject.projectCode} · reporting period{" "}
              {formatDate(period.periodStart)} – {formatDate(period.periodEnd)} ·{" "}
              {humanise(period.status)}
            </>
          ) : (
            <>
              {activeProject.projectCode} · no open reporting period — nothing can be
              posted until one exists
            </>
          )
        }
        actions={
          <>
            {roleHasPermission(role, "recovery.create") ? (
              <LinkButton href="/dashboard/recoveries/new">
                <Plus className="size-3.5" strokeWidth={1.75} />
                New recovery
              </LinkButton>
            ) : null}
            {roleHasPermission(role, "movement.create") ? (
              <LinkButton href="/dashboard/movements/new" variant="outline">
                <ArrowLeftRight className="size-3.5" strokeWidth={1.5} />
                Transfer
              </LinkButton>
            ) : null}
          </>
        }
      />

      {/* ---------------- Headline figures ---------------- */}
      <MetricRow className="mb-4">
        <Metric
          label="Recovered"
          value={formatKg(Number(balance.recovered))}
          unit="kg"
          detail={`${counts.accepted} of ${counts.recoveries} recoveries accepted`}
        />
        <Metric
          label="Held in containers"
          value={formatKg(Number(balance.held))}
          unit="kg"
          detail={`across ${counts.containers} containers`}
        />
        <Metric
          label="Destroyed"
          value={formatKg(Number(balance.destroyed))}
          unit="kg"
          detail={`${counts.destructions} destruction events`}
        />
        <Metric
          label="Unaccounted"
          value={balance.unaccounted}
          unit="kg"
          detail={
            balance.reconciles ? "conservation holds exactly" : "system defect — investigate"
          }
        />
      </MetricRow>

      {/* ---------------- Conservation ---------------- */}
      {!balance.reconciles ? (
        <Link
          href="/dashboard/mass-balance"
          className="mb-4 flex items-start gap-3 rounded-xl border border-critical/30 bg-critical-muted px-4 py-3 transition-colors hover:bg-critical-muted/70"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-critical" strokeWidth={1.5} />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-critical-foreground dark:text-critical">
              {balance.unaccounted} kg cannot be accounted for
            </span>
            <span className="mt-0.5 block text-[12px] text-muted-foreground">
              This is a software defect, not an operational discrepancy — physical losses
              are already recorded on the right-hand side of the identity.
            </span>
          </span>
        </Link>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* ---------------- Material flow ---------------- */}
          <Panel title="Material flow" bodyClassName="p-0">
            <ul className="divide-y">
              {overview.flow.map((stage) => (
                <li
                  key={stage.label}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{stage.label}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {stage.detail}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[15px] tabular-nums">
                    {formatKg(stage.quantity)}
                    <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
              Each stage is derived from the movement ledger rather than accumulated as
              material moves, so no stage can drift from what was actually posted.
            </p>
          </Panel>

          {/* ---------------- Exceptions ---------------- */}
          <Panel
            title="Open exceptions"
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
            {overview.openExceptions.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="Nothing outstanding"
                  detail="Every measurement has agreed within its configured tolerance."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {overview.openExceptions.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/dashboard/exceptions/${e.reference}`}
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-[13px] font-medium">{e.exceptionType}</span>
                          <SeverityBadge severity={humanise(e.severity)} />
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {e.entityLabel ?? e.reference}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[12px] text-muted-foreground">
                          {e.description}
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
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* ---------------- Readiness ---------------- */}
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
                    className="flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-accent/50"
                  >
                    <span className="mt-0.5 shrink-0">
                      {check.state === "pass" ? (
                        <Check className="size-3.5 text-success" strokeWidth={2} />
                      ) : (
                        <TriangleAlert
                          className={cn(
                            "size-3.5",
                            check.blocking ? "text-critical" : "text-warning",
                          )}
                          strokeWidth={1.75}
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-medium">{check.label}</span>
                      <span className="block text-[11px] leading-relaxed text-muted-foreground">
                        {check.detail}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-[12px] text-muted-foreground">
                {readiness.blockers === 0
                  ? "Nothing blocking a period lock"
                  : `${readiness.blockers} blocking ${readiness.blockers === 1 ? "check" : "checks"}`}
              </span>
              <StatusBadge
                status={readiness.blockers === 0 ? "Approved" : "Blocked"}
                dot={false}
              />
            </div>
          </Panel>

          {/* ---------------- Inventory ---------------- */}
          <Panel
            title="Fullest containers"
            bodyClassName="p-0"
            action={
              <Link
                href="/dashboard/containers"
                className="text-[12px] text-muted-foreground underline-offset-4 hover:underline"
              >
                All containers
              </Link>
            }
          >
            {overview.inventory.length === 0 ? (
              <div className="p-4">
                <EmptyState title="Nothing held" detail="No container holds material." />
              </div>
            ) : (
              <ul className="divide-y">
                {overview.inventory.map((c) => {
                  const pct = c.capacity > 0 ? (c.balance / c.capacity) * 100 : 0;
                  return (
                    <li key={c.code} className="px-4 py-2.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <Link
                          href={`/dashboard/containers/${c.code}`}
                          className="font-mono text-[12px] font-medium underline-offset-4 hover:underline"
                        >
                          {c.code}
                        </Link>
                        <span className="font-mono text-[12px] tabular-nums">
                          {formatKg(c.balance)}
                          <span className="ml-1 text-[10px] text-muted-foreground">
                            / {formatKg(c.capacity)} kg
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            pct > 90 ? "bg-warning" : "bg-foreground/40",
                          )}
                          style={{ width: `${Math.min(pct, 100)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {/* ---------------- Activity ---------------- */}
          <Panel title="Recent activity" bodyClassName="p-0">
            {overview.recentActivity.length === 0 ? (
              <div className="p-4">
                <EmptyState title="No activity yet" detail="Nothing has been recorded." />
              </div>
            ) : (
              <ul className="divide-y">
                {overview.recentActivity.map((event) => (
                  <li key={event.id} className="px-4 py-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(event.occurredAt.toISOString())}
                      </span>
                      <span className="text-[12px] font-medium">{event.actor}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {event.action}
                      </span>
                    </div>
                    {event.reason ? (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {event.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </Page>
  );
}
