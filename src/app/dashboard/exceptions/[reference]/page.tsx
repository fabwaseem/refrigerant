import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
} from "@/components/dashboard/page-shell";
import { SeverityBadge, StatusBadge } from "@/components/status-badge";
import { ResolutionForm } from "./resolution-form";
import { EXCEPTIONS, PROJECT } from "@/lib/data";
import { formatDateTime } from "@/lib/format";

export async function generateStaticParams() {
  return EXCEPTIONS.map((e) => ({ reference: e.reference }));
}

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/exceptions/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Exception ${reference}` };
}

/** Where an affected record lives, so the reviewer can open it directly. */
function entityHref(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case "Recovery":
      return `/dashboard/recoveries/${entityId}`;
    case "Container":
      return `/dashboard/containers/${entityId}`;
    case "Sample":
      return `/dashboard/samples/${entityId}`;
    case "Shipment":
      return `/dashboard/shipments/${entityId}`;
    case "Destruction":
      return `/dashboard/destruction/${entityId}`;
    default:
      return null;
  }
}

export default async function ExceptionDetailPage({
  params,
}: PageProps<"/dashboard/exceptions/[reference]">) {
  const { reference } = await params;
  const exception = EXCEPTIONS.find((e) => e.reference === reference);
  if (!exception) notFound();

  const href = entityHref(exception.entityType, exception.entityId);
  const resolved = exception.status === "Resolved";

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/exceptions"
        backLabel="Exceptions"
        eyebrow={exception.reference}
        title={exception.exceptionType}
        status={
          <>
            <SeverityBadge severity={exception.severity} />
            <StatusBadge status={exception.status} />
          </>
        }
        meta={
          <>
            Detected {formatDateTime(exception.detectedAt)} · assigned to{" "}
            {exception.assignedTo}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Issue" bodyClassName="p-5">
            <p className="text-[14px] leading-relaxed">{exception.description}</p>

            {exception.detail ? (
              <dl className="mt-5 grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2">
                {exception.detail.map((d) => (
                  <div key={d.label} className="bg-card px-3 py-2.5">
                    <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                      {d.label}
                    </dt>
                    <dd className="mt-1 font-mono text-[14px] tabular-nums">
                      {d.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </Panel>

          <Panel title="Affected record" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Entity type">{exception.entityType}</Field>
              <Field label="Reference" mono>
                {href ? (
                  <Link href={href} className="underline-offset-4 hover:underline">
                    {exception.entityId}
                  </Link>
                ) : (
                  exception.entityId
                )}
              </Field>
            </FieldGrid>
            {href ? (
              <Link
                href={href}
                className="mt-4 inline-block text-[13px] font-medium underline-offset-4 hover:underline"
              >
                Open {exception.entityLabel} →
              </Link>
            ) : null}
          </Panel>

          {resolved ? (
            <Panel title="Resolution" bodyClassName="p-5">
              <p className="flex items-start gap-2.5 text-[14px] leading-relaxed">
                <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} />
                {exception.resolution}
              </p>
              <p className="mt-3 border-t pt-3 text-[11px] text-muted-foreground">
                Resolved{" "}
                {exception.resolvedAt ? formatDateTime(exception.resolvedAt) : "—"}
              </p>
            </Panel>
          ) : (
            <ResolutionForm reference={exception.reference} />
          )}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Applicable tolerance" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Receipt" mono>
                {PROJECT.tolerances.receiptKg} kg
              </Field>
              <Field label="Transfer" mono>
                {PROJECT.tolerances.transferKg} kg
              </Field>
              <Field label="Shipment" mono>
                {PROJECT.tolerances.shipmentPercent}%
              </Field>
              <Field label="Composition" mono>
                ±{PROJECT.tolerances.compositionPercent}%
              </Field>
            </FieldGrid>
            <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Tolerances are project configuration, not hard-coded rules. Changing
              them is itself an audited action and does not retroactively close
              exceptions already raised.
            </p>
          </Panel>

          <Panel title="Effect on verification" bodyClassName="p-5">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {exception.severity === "High" ? (
                <>
                  This is a blocking issue. The reporting period cannot be locked
                  or submitted for verification while it remains open.
                </>
              ) : (
                <>
                  This does not block the reporting period on its own, but it will
                  appear in the verification package and the verifier will expect
                  an explanation.
                </>
              )}
            </p>
            <Link
              href="/dashboard/reporting-periods"
              className="mt-4 inline-block text-[13px] font-medium underline-offset-4 hover:underline"
            >
              Reporting period readiness →
            </Link>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
