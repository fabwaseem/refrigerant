import type { Metadata } from "next";
import { FileSpreadsheet, FileText, Package } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import {
  AUDIT_EVENTS,
  CONTAINERS,
  EVIDENCE,
  EXCEPTIONS,
  MOVEMENTS,
  RECOVERIES,
  SAMPLES,
  DESTRUCTIONS,
} from "@/lib/data";

export const metadata: Metadata = { title: "Reports" };

/** Export set required by MVP plan §15. */
const REPORTS = [
  {
    name: "Recovery register",
    detail: "Every recovery event with technician, equipment, provenance and evidence status.",
    rows: RECOVERIES.length,
    formats: ["CSV", "XLSX"],
  },
  {
    name: "Container register",
    detail: "Container identity, tare, capacity, current location and derived balance.",
    rows: CONTAINERS.length,
    formats: ["CSV", "XLSX"],
  },
  {
    name: "Chain of custody",
    detail: "Chronological material events across the full custody chain.",
    rows: MOVEMENTS.length,
    formats: ["CSV", "PDF"],
  },
  {
    name: "Transfer history",
    detail: "Every movement with source lines, destination lines and recorded loss.",
    rows: MOVEMENTS.length,
    formats: ["CSV", "XLSX"],
  },
  {
    name: "Mass balance",
    detail: "Reconciliation by container, batch, facility and reporting period.",
    rows: CONTAINERS.length,
    formats: ["CSV", "XLSX"],
  },
  {
    name: "Sampling and lab results",
    detail: "Sample custody, composition rows, effective GWP and report references.",
    rows: SAMPLES.length,
    formats: ["CSV", "PDF"],
  },
  {
    name: "Destruction records",
    detail: "Feed, eligible and destroyed quantities with certificate references.",
    rows: DESTRUCTIONS.length,
    formats: ["CSV", "PDF"],
  },
  {
    name: "Evidence index",
    detail: "Every file with its linked record, uploader, timestamp and checksum.",
    rows: EVIDENCE.length,
    formats: ["CSV"],
  },
  {
    name: "Exception register",
    detail: "All exceptions with severity, resolution type and justification.",
    rows: EXCEPTIONS.length,
    formats: ["CSV"],
  },
  {
    name: "Audit history",
    detail: "Complete append-only change log for the reporting period.",
    rows: AUDIT_EVENTS.length,
    formats: ["CSV"],
  },
] as const;

export default function ReportsPage() {
  return (
    <Page>
      <PageHeader
        title="Reports"
        meta="Machine-readable exports plus the complete verification package"
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel title="Registers" className="lg:col-span-8" bodyClassName="p-0">
          <ul className="divide-y">
            {REPORTS.map((report) => (
              <li
                key={report.name}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[13px] font-medium">{report.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {report.rows} rows
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    {report.detail}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {report.formats.map((format) => (
                    <Button
                      key={format}
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-[12px]"
                      nativeButton
                    >
                      {format === "CSV" || format === "XLSX" ? (
                        <FileSpreadsheet className="size-3.5" strokeWidth={1.5} />
                      ) : (
                        <FileText className="size-3.5" strokeWidth={1.5} />
                      )}
                      {format}
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel title="Verification package" bodyClassName="p-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
              <Package className="size-4 text-muted-foreground" strokeWidth={1.5} />
            </span>
            <h3 className="mt-4 text-[15px] font-medium tracking-tight">
              Full evidence archive
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              A single downloadable archive containing every register above plus the
              underlying evidence files, structured so a verifier can work through
              it without database access.
            </p>

            <pre className="mt-4 overflow-x-auto rounded-lg border bg-muted p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
              {`/project-summary
/recovery-register
/container-register
/chain-of-custody
/mass-balance
/lab-analysis
/destruction
/exceptions
/audit-log
/evidence/`}
            </pre>

            <Button className="mt-4 h-10 w-full text-[13px]" nativeButton>
              Generate package
            </Button>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Generated asynchronously — you will be notified when the archive is
              ready.
            </p>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
