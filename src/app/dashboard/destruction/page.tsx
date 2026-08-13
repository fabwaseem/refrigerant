import type { Metadata } from "next";
import Link from "next/link";
import { Flame, ShieldCheck, TriangleAlert } from "lucide-react";
import { Page, PageHeader, Panel, Field, FieldGrid } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { DESTRUCTIONS, DESTRUCTION_FACILITIES } from "@/lib/data";
import { formatDate, formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Destruction" };

export default function DestructionPage() {
  return (
    <Page>
      <PageHeader
        title="Destruction"
        meta="Destruction batches and the facilities authorised to process them"
      />

      <div className="mb-4 grid gap-4 md:grid-cols-2">
        {DESTRUCTIONS.map((destruction) => {
          const facility = DESTRUCTION_FACILITIES.find(
            (f) => f.id === destruction.facilityId,
          );
          const missingCertificate = !destruction.certificateReference;

          return (
            <Link
              key={destruction.id}
              href={`/dashboard/destruction/${destruction.reference}`}
              className="flex flex-col rounded-xl border bg-card p-5 transition-colors duration-200 hover:bg-accent/40"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                    <Flame className="size-4 text-muted-foreground" strokeWidth={1.5} />
                  </span>
                  <div>
                    <p className="font-mono text-[15px] font-medium">
                      {destruction.reference}
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                      {destruction.batchReference}
                    </p>
                  </div>
                </div>
                <StatusBadge status={destruction.status} />
              </div>

              <dl className="mt-5 grid grid-cols-3 gap-4 border-t pt-4">
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Feed
                  </dt>
                  <dd className="mt-1 font-mono text-[14px] tabular-nums">
                    {formatKg(destruction.feedQuantity)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Eligible
                  </dt>
                  <dd className="mt-1 font-mono text-[14px] tabular-nums">
                    {formatKg(destruction.eligibleQuantity)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Destroyed
                  </dt>
                  <dd className="mt-1 font-mono text-[14px] text-success tabular-nums">
                    {formatKg(destruction.destroyedQuantity)}
                  </dd>
                </div>
              </dl>

              <p className="mt-4 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                {missingCertificate ? (
                  <>
                    <TriangleAlert className="size-3.5 text-warning" strokeWidth={1.75} />
                    <span className="text-warning">Certificate outstanding</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="size-3.5 text-success" strokeWidth={1.75} />
                    Certificate {destruction.certificateReference} ·{" "}
                    {formatDate(destruction.destroyedAt)}
                  </>
                )}
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">{facility?.name}</p>
            </Link>
          );
        })}
      </div>

      <Panel title="Approved destruction facilities" bodyClassName="p-5">
        {DESTRUCTION_FACILITIES.map((facility) => (
          <FieldGrid key={facility.id} columns={4}>
            <Field label="Facility" className="col-span-2">
              {facility.name}
            </Field>
            <Field label="Technology">{facility.technology}</Field>
            <Field label="DRE" mono>
              {facility.dre}%
            </Field>
            <Field label="Permit" mono>
              {facility.permitReference}
            </Field>
            <Field label="Permit expiry">{formatDate(facility.permitExpiry)}</Field>
            <Field label="Validation">{facility.validationStatus}</Field>
            <Field label="Validated">{formatDate(facility.validatedAt)}</Field>
            <Field label="Address" className="col-span-4">
              {facility.address}, {facility.country}
            </Field>
          </FieldGrid>
        ))}
      </Panel>
    </Page>
  );
}
