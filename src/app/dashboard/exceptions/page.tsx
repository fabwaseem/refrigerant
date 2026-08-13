import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { SeverityBadge, StatusBadge } from "@/components/status-badge";
import { EXCEPTIONS } from "@/lib/data";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Exceptions" };

const SEVERITY_ORDER = { High: 0, Medium: 1, Low: 2 } as const;

export default function ExceptionsPage() {
  const open = EXCEPTIONS.filter((e) => e.status !== "Resolved").sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  const resolved = EXCEPTIONS.filter((e) => e.status === "Resolved");

  const counts = {
    High: open.filter((e) => e.severity === "High").length,
    Medium: open.filter((e) => e.severity === "Medium").length,
    Low: open.filter((e) => e.severity === "Low").length,
  };

  return (
    <Page>
      <PageHeader
        title="Exceptions"
        meta="Discrepancies and missing data blocking verification. Nothing here is dismissed automatically."
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {(["High", "Medium", "Low"] as const).map((severity) => (
          <span
            key={severity}
            className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2"
          >
            <SeverityBadge severity={severity} />
            <span className="font-mono text-[15px] tabular-nums">
              {counts[severity]}
            </span>
          </span>
        ))}
        <span className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Resolved
          </span>
          <span className="font-mono text-[15px] tabular-nums">
            {resolved.length}
          </span>
        </span>
      </div>

      <div className="flex flex-col gap-4">
        <Panel title={`Open — ${open.length}`} bodyClassName="p-0">
          <ul className="divide-y">
            {open.map((exception) => (
              <li key={exception.id}>
                <Link
                  href={`/dashboard/exceptions/${exception.reference}`}
                  className="flex items-start gap-4 px-4 py-4 transition-colors duration-200 hover:bg-accent/60"
                >
                  <SeverityBadge severity={exception.severity} className="mt-0.5" />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[12px] text-muted-foreground">
                        {exception.reference}
                      </span>
                      <span className="text-[13px] font-medium">
                        {exception.entityLabel}
                      </span>
                      <StatusBadge status={exception.status} />
                    </div>
                    <p className="mt-1 text-[13px] text-muted-foreground">
                      {exception.description}
                    </p>

                    {exception.detail ? (
                      <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1">
                        {exception.detail.map((d) => (
                          <div key={d.label} className="flex items-baseline gap-2">
                            <dt className="text-[11px] text-muted-foreground">
                              {d.label}
                            </dt>
                            <dd className="font-mono text-[12px] tabular-nums">
                              {d.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}

                    <p className="mt-2 text-[11px] text-muted-foreground">
                      Detected {formatDateTime(exception.detectedAt)} · assigned to{" "}
                      {exception.assignedTo}
                    </p>
                  </div>

                  <ArrowRight
                    className="mt-1 size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={`Resolved — ${resolved.length}`} bodyClassName="p-0">
          <ul className="divide-y">
            {resolved.map((exception) => (
              <li key={exception.id}>
                <Link
                  href={`/dashboard/exceptions/${exception.reference}`}
                  className="flex items-start gap-4 px-4 py-3 transition-colors duration-200 hover:bg-accent/60"
                >
                  <Check
                    className="mt-0.5 size-4 shrink-0 text-success"
                    strokeWidth={2}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-mono text-[12px] text-muted-foreground">
                        {exception.reference}
                      </span>
                      <span className="text-[13px]">{exception.entityLabel}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                      {exception.resolution}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
