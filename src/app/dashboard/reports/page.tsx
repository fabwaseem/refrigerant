import type { Metadata } from "next";
import { Check, Download, Package, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { requireDashboardContext } from "@/server/context";
import { REPORTS, reportRowCounts, type ReportKey } from "@/server/reports";
import { projectMassBalance, periodReadiness } from "@/server/mass-balance";
import { roleHasPermission } from "@/lib/auth/permissions";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

/** Live data — every export is extracted from the ledger at the moment it is asked for. */
export default async function ReportsPage() {
  const { activeProject, role } = await requireDashboardContext();

  if (!roleHasPermission(role, "report.export")) {
    return (
      <Page>
        <PageHeader title="Reports & exports" />
        <EmptyState
          title="You cannot export from this project"
          detail={`The "${role}" role does not hold the report.export permission.`}
        />
      </Page>
    );
  }

  const [counts, balance, readiness] = await Promise.all([
    reportRowCounts(activeProject.id),
    projectMassBalance(activeProject.id),
    periodReadiness(activeProject.id),
  ]);

  const keys = Object.keys(REPORTS) as ReportKey[];
  const blockers = readiness.blockers;

  return (
    <Page>
      <PageHeader
        title="Reports & exports"
        meta="Every export is extracted from the movement ledger when you ask for it — nothing here is pre-computed or cached"
      />

      {/* ---------------- Verification package ---------------- */}
      <Panel title="Verification package" bodyClassName="p-5" className="mb-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              A single <code className="font-mono text-[12px]">.tar.gz</code> containing
              every register as CSV, every active evidence file, and a manifest with the
              checksums to re-verify them. Evidence is re-hashed while the package is
              built, so a mismatch is reported rather than shipped quietly.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] ring-1 ring-inset",
                  balance.reconciles
                    ? "bg-success-muted text-success-foreground ring-success/25 dark:text-success"
                    : "bg-critical-muted text-critical-foreground ring-critical/25 dark:text-critical",
                )}
              >
                {balance.reconciles ? (
                  <Check className="size-3" strokeWidth={2} />
                ) : (
                  <TriangleAlert className="size-3" strokeWidth={1.75} />
                )}
                {balance.reconciles
                  ? "Conservation holds"
                  : `${balance.unaccounted} kg unaccounted`}
              </span>

              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] ring-1 ring-inset",
                  blockers === 0
                    ? "bg-success-muted text-success-foreground ring-success/25 dark:text-success"
                    : "bg-warning-muted text-warning-foreground ring-warning/25 dark:text-warning",
                )}
              >
                {blockers === 0 ? (
                  <Check className="size-3" strokeWidth={2} />
                ) : (
                  <TriangleAlert className="size-3" strokeWidth={1.75} />
                )}
                {blockers === 0
                  ? "No blocking readiness checks"
                  : `${blockers} blocking ${blockers === 1 ? "check" : "checks"}`}
              </span>
            </div>

            {blockers > 0 ? (
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                The package can still be built — it is the honest state of the project,
                and its manifest will say so. Nothing is withheld because it is
                inconvenient.
              </p>
            ) : null}
          </div>

          {/* A plain link, not a button with a fetch: the browser already knows how to
              download a file, and doing it any other way buffers the archive twice. */}
          <a
            href={`/api/reports/package?project=${activeProject.id}`}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Package className="size-4" strokeWidth={1.5} />
            Build package
          </a>
        </div>
      </Panel>

      {/* ---------------- Individual registers ---------------- */}
      <Panel title="Registers" bodyClassName="p-0">
        <ul className="divide-y">
          {keys.map((key) => (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{REPORTS[key].title}</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                  {REPORTS[key].detail}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                  {formatCount(counts[key])} rows
                </span>
                <a
                  href={`/api/reports/${key}?project=${activeProject.id}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors hover:bg-accent"
                >
                  <Download className="size-3.5" strokeWidth={1.5} />
                  CSV
                </a>
              </div>
            </li>
          ))}
        </ul>
        <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          Exports are flat extracts written as SQL rather than assembled from the screens,
          so there is exactly one definition of what each register contains.
        </p>
      </Panel>
    </Page>
  );
}
