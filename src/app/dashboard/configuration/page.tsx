import type { Metadata } from "next";
import { Check, X } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { PROJECT, REFRIGERANTS } from "@/lib/data";

export const metadata: Metadata = { title: "Configuration" };

/** Evidence requirements are configuration, not code (MVP plan §3.7, §32). */
const EVIDENCE_MATRIX = [
  { event: "Recovery", evidence: "Equipment photo", source: "Technician", required: true },
  { event: "Recovery", evidence: "Nameplate photo", source: "Technician", required: true },
  { event: "Recovery", evidence: "Technician attestation", source: "Technician", required: true },
  { event: "Recovery", evidence: "Recovery setup photo", source: "Technician", required: false },
  { event: "Receipt", evidence: "Weight record", source: "Facility", required: true },
  { event: "Sample", evidence: "Lab report", source: "Laboratory", required: true },
  { event: "Shipment", evidence: "Transport document", source: "Logistics", required: true },
  { event: "Destruction", evidence: "Destruction certificate", source: "Facility", required: true },
  { event: "Destruction", evidence: "Facility permit", source: "Facility", required: true },
] as const;

export default function ConfigurationPage() {
  return (
    <Page>
      <PageHeader
        title="Configuration"
        meta="Protocol rules are configuration so they can change with methodology version, country or project without a code change"
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Evidence requirements" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b">
                    {["Event", "Required evidence", "Source", "Mandatory"].map((h, i) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                          i === 3 ? "text-center" : "text-left"
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {EVIDENCE_MATRIX.map((row, i) => (
                    <tr key={i} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5">{row.event}</td>
                      <td className="px-4 py-2.5">{row.evidence}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {row.source}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {row.required ? (
                          <Check className="mx-auto size-3.5 text-success" strokeWidth={2} />
                        ) : (
                          <X
                            className="mx-auto size-3.5 text-muted-foreground/30"
                            strokeWidth={1.75}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Refrigerant master data" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b">
                    {["Code", "Name", "Category", "GWP", "Eligible"].map((h, i) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                          i >= 3 ? "text-right" : "text-left"
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {REFRIGERANTS.map((refrigerant) => (
                    <tr key={refrigerant.code} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5 font-mono text-[12px] font-medium">
                        {refrigerant.code}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {refrigerant.name}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {refrigerant.category}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                        {refrigerant.gwp || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {refrigerant.eligible ? (
                          <Check
                            className="ml-auto size-3.5 text-success"
                            strokeWidth={2}
                          />
                        ) : (
                          <X
                            className="ml-auto size-3.5 text-muted-foreground/30"
                            strokeWidth={1.75}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Tolerances" bodyClassName="p-5">
            <dl className="space-y-4">
              {[
                {
                  label: "Receipt discrepancy",
                  value: `${PROJECT.tolerances.receiptKg} kg`,
                  detail: "Declared recovery total vs measured net at facility receipt.",
                },
                {
                  label: "Transfer variance",
                  value: `${PROJECT.tolerances.transferKg} kg`,
                  detail: "Source quantity vs destination received plus recorded loss.",
                },
                {
                  label: "Shipment variance",
                  value: `${PROJECT.tolerances.shipmentPercent}%`,
                  detail: "Dispatch weight vs destination receipt weight.",
                },
                {
                  label: "Composition total",
                  value: `±${PROJECT.tolerances.compositionPercent}%`,
                  detail: "Laboratory composition rows must reconcile to 100%.",
                },
              ].map((row) => (
                <div key={row.label} className="border-b pb-4 last:border-b-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-[13px] font-medium">{row.label}</dt>
                    <dd className="font-mono text-[15px] tabular-nums">{row.value}</dd>
                  </div>
                  <p className="mt-1 text-[12px] text-muted-foreground">{row.detail}</p>
                </div>
              ))}
            </dl>
          </Panel>

          <Panel title="Methodology" bodyClassName="p-5">
            <p className="text-[14px] font-medium">{PROJECT.methodology}</p>
            <p className="mt-1 font-mono text-[12px] text-muted-foreground">
              Version {PROJECT.methodologyVersion}
            </p>
            <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              The methodology version is retained against every historical record.
              Upgrading the project to a newer protocol version does not
              retroactively reinterpret transactions already posted under the old
              one.
            </p>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
