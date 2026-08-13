import type { Metadata } from "next";
import { Page, PageHeader, Panel, Field, FieldGrid } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { PROJECT, REPORTING_PERIODS, TOTAL_RECOVERED } from "@/lib/data";
import { formatDate, formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <Page>
      <PageHeader title="Projects" meta="Every operational record belongs to a project" />

      <div className="flex flex-col gap-4">
        <Panel
          title={PROJECT.code}
          bodyClassName="p-5"
          action={<StatusBadge status={PROJECT.status} />}
        >
          <h2 className="text-[18px] font-medium tracking-tight">{PROJECT.name}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {formatKg(TOTAL_RECOVERED)} kg recovered across{" "}
            {REPORTING_PERIODS.length} reporting periods
          </p>

          <FieldGrid columns={4} className="mt-5 border-t pt-5">
            <Field label="Proponent" className="col-span-2">
              {PROJECT.proponent}
            </Field>
            <Field label="Project manager">{PROJECT.manager}</Field>
            <Field label="Country">{PROJECT.country}</Field>
            <Field label="Methodology" className="col-span-2">
              {PROJECT.methodology}
            </Field>
            <Field label="Version" mono>
              v{PROJECT.methodologyVersion}
            </Field>
            <Field label="Default unit" mono>
              {PROJECT.defaultUnit}
            </Field>
            <Field label="Start date">{formatDate(PROJECT.startDate)}</Field>
            <Field label="End date">{formatDate(PROJECT.endDate)}</Field>
            <Field label="Reporting timezone">{PROJECT.timezone}</Field>
          </FieldGrid>
        </Panel>

        <Panel title="Draft projects" bodyClassName="p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-medium">KSA Cold Chain Recovery</p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                SAU-RFG-002 · Saudi Arabia · not yet activated
              </p>
            </div>
            <StatusBadge status="Draft" />
          </div>
          <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
            Inactive projects cannot receive production transactions. Activation
            requires a methodology version, a project manager, at least one
            reporting period and an approved destruction facility.
          </p>
        </Panel>
      </div>
    </Page>
  );
}
