import type { Metadata } from "next";
import Link from "next/link";
import {
  Plus,
  ScanLine,
  ArrowLeftRight,
  ArrowRight,
  Check,
  TriangleAlert,
} from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  LinkButton,
} from "@/components/dashboard/page-shell";
import { MaterialFlow } from "@/components/dashboard/material-flow";
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { formatDateTime, formatKg } from "@/lib/format";
import {
  AUDIT_EVENTS,
  CONTAINERS,
  CURRENT_PERIOD,
  OPEN_EXCEPTIONS,
  PROJECT,
  RECOVERIES,
  TOTAL_DESTROYED,
  TOTAL_IN_INVENTORY,
  TOTAL_IN_TRANSIT,
  TOTAL_RECOVERED,
  TOTAL_UNRECONCILED,
  containerBalance,
  materialFlow,
  readinessScore,
} from "@/lib/data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  const flow = materialFlow();
  const readiness = readinessScore();
  const topExceptions = [...OPEN_EXCEPTIONS]
    .sort((a, b) => {
      const rank = { High: 0, Medium: 1, Low: 2 } as const;
      return rank[a.severity] - rank[b.severity];
    })
    .slice(0, 4);

  const inventory = [
    {
      label: "At aggregation",
      count: CONTAINERS.filter(
        (c) => containerBalance(c.id) > 0 && c.containerType !== "Aggregation tank",
      ).length,
    },
    {
      label: "Aggregation tanks",
      count: CONTAINERS.filter(
        (c) => c.containerType === "Aggregation tank" && containerBalance(c.id) > 0,
      ).length,
    },
    {
      label: "Empty containers",
      count: CONTAINERS.filter((c) => containerBalance(c.id) <= 0).length,
    },
    {
      label: "Flagged containers",
      count: OPEN_EXCEPTIONS.filter((e) => e.entityType === "Container").length,
    },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow={PROJECT.code}
        title={PROJECT.name}
        status={<StatusBadge status={PROJECT.status} />}
        meta={
          <>
            Reporting period {formatPeriod()} ·{" "}
            <span className="text-foreground">{CURRENT_PERIOD.status}</span> ·{" "}
            {PROJECT.methodology} v{PROJECT.methodologyVersion}
          </>
        }
        actions={
          <>
            <LinkButton href="/dashboard/recoveries/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              New recovery
            </LinkButton>
            <LinkButton href="/dashboard/containers" variant="outline">
              <ScanLine className="size-3.5" strokeWidth={1.5} />
              Scan container
            </LinkButton>
            <LinkButton href="/dashboard/movements/new" variant="outline">
              <ArrowLeftRight className="size-3.5" strokeWidth={1.5} />
              Create transfer
            </LinkButton>
          </>
        }
      />

      {/* ---------------- Primary operational metrics (spec §4.2) ------------- */}
      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-5">
        <Metric label="Recovered" value={TOTAL_RECOVERED} />
        <Metric label="In inventory" value={TOTAL_IN_INVENTORY} />
        <Metric label="In transit" value={TOTAL_IN_TRANSIT} />
        <Metric label="Destroyed" value={TOTAL_DESTROYED} tone="success" />
        <Metric
          label="Unreconciled"
          value={TOTAL_UNRECONCILED}
          tone={TOTAL_UNRECONCILED > 0 ? "critical" : "default"}
          href="/dashboard/mass-balance"
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* ---------------- Material flow ---------------- */}
        <Panel
          title="Material flow"
          className="lg:col-span-5"
          bodyClassName="p-5"
          action={
            <Link
              href="/dashboard/mass-balance"
              className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Mass balance →
            </Link>
          }
        >
          <MaterialFlow stages={flow} />
        </Panel>

        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* ---------------- Exceptions ---------------- */}
          <Panel
            title="Requires attention"
            bodyClassName="p-0"
            action={
              <Link
                href="/dashboard/exceptions"
                className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
              >
                View all ({OPEN_EXCEPTIONS.length}) →
              </Link>
            }
          >
            <ul className="divide-y">
              {topExceptions.map((exception) => (
                <li key={exception.id}>
                  <Link
                    href={`/dashboard/exceptions/${exception.reference}`}
                    className="flex items-start gap-3 px-4 py-3 transition-colors duration-200 hover:bg-accent/60"
                  >
                    <SeverityBadge severity={exception.severity} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[13px] font-medium">
                          {exception.entityLabel}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {exception.reference}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                        {exception.description}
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
          </Panel>

          {/* ---------------- Verification readiness ---------------- */}
          <Panel
            title="Verification readiness"
            bodyClassName="p-5"
            action={
              <Link
                href="/dashboard/reporting-periods"
                className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
              >
                Reporting period →
              </Link>
            }
          >
            <div className="flex items-center gap-5">
              <div className="shrink-0">
                <span className="font-mono text-[34px] leading-none tracking-tight tabular-nums">
                  {readiness.percent}
                  <span className="text-[18px] text-muted-foreground">%</span>
                </span>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {readiness.passed} of {readiness.total} checks passing
                </p>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex h-1.5 gap-1">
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
                {readiness.blockers > 0 ? (
                  <p className="mt-3 flex items-center gap-1.5 text-[12px] text-critical">
                    <TriangleAlert className="size-3.5" strokeWidth={1.5} />
                    {readiness.blockers} blocking{" "}
                    {readiness.blockers === 1 ? "issue" : "issues"} — period cannot
                    be locked
                  </p>
                ) : (
                  <p className="mt-3 flex items-center gap-1.5 text-[12px] text-success">
                    <Check className="size-3.5" strokeWidth={1.5} />
                    Ready to lock
                  </p>
                )}
              </div>
            </div>

            <ul className="mt-5 grid gap-x-6 gap-y-2 border-t pt-4 sm:grid-cols-2">
              {readiness.checks.map((check) => (
                <li key={check.label}>
                  <Link
                    href={check.href}
                    className="group flex items-start gap-2 text-[12px]"
                  >
                    {check.state === "pass" ? (
                      <Check
                        className="mt-px size-3.5 shrink-0 text-success"
                        strokeWidth={2}
                      />
                    ) : (
                      <TriangleAlert
                        className={cn(
                          "mt-px size-3.5 shrink-0",
                          check.blocking ? "text-critical" : "text-warning",
                        )}
                        strokeWidth={1.75}
                      />
                    )}
                    <span className="min-w-0 text-muted-foreground transition-colors group-hover:text-foreground">
                      {check.detail}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      {/* ---------------- Inventory + recent activity ---------------- */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Panel title="Container inventory" className="lg:col-span-4" bodyClassName="p-0">
          <ul className="divide-y">
            {inventory.map((row) => (
              <li
                key={row.label}
                className="flex items-center justify-between px-4 py-3"
              >
                <span className="text-[13px] text-muted-foreground">{row.label}</span>
                <span className="font-mono text-[15px] tabular-nums">{row.count}</span>
              </li>
            ))}
          </ul>
          <div className="border-t px-4 py-3">
            <Link
              href="/dashboard/containers"
              className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Container register →
            </Link>
          </div>
        </Panel>

        <Panel
          title="Recent material activity"
          className="lg:col-span-8"
          bodyClassName="p-0"
          action={
            <Link
              href="/dashboard/audit"
              className="text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Audit log →
            </Link>
          }
        >
          <ul className="divide-y">
            {AUDIT_EVENTS.slice(0, 6).map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3"
              >
                <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                  {formatDateTime(event.occurredAt)}
                </span>
                <span className="min-w-0 flex-1 text-[13px]">
                  <span className="font-medium">{event.actor}</span>{" "}
                  <span className="text-muted-foreground">{event.action}</span>{" "}
                  <span className="font-mono text-[12px]">{event.entityId}</span>
                </span>
                {event.newValue ? (
                  <span className="truncate text-[12px] text-muted-foreground">
                    {event.newValue}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <p className="mt-6 text-[11px] text-muted-foreground">
        {RECOVERIES.length} recovery events · {CONTAINERS.length} registered
        containers · every quantity above is derived from the movement ledger.
      </p>
    </Page>
  );
}

/* -------------------------------------------------------------------------- */

function Metric({
  label,
  value,
  tone = "default",
  href,
  className,
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "critical";
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums",
          tone === "success" && "text-success",
          tone === "critical" && "text-critical",
        )}
      >
        {formatKg(value)}
        <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">
          kg
        </span>
      </p>
    </>
  );

  return (
    <div className={cn("bg-card", className)}>
      {href ? (
        <Link
          href={href}
          className="block px-4 py-4 transition-colors duration-200 hover:bg-accent/50"
        >
          {body}
        </Link>
      ) : (
        <div className="px-4 py-4">{body}</div>
      )}
    </div>
  );
}

function formatPeriod() {
  const start = new Date(CURRENT_PERIOD.periodStart);
  const end = new Date(CURRENT_PERIOD.periodEnd);
  const fmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}
