import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Variance } from "@/components/quantity";
import { EvidenceList } from "@/components/dashboard/evidence-list";
import {
  DESTRUCTION_FACILITIES,
  EXCEPTIONS,
  PROJECT,
  SHIPMENTS,
  containerById,
  evidenceFor,
} from "@/lib/data";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";

export async function generateStaticParams() {
  return SHIPMENTS.map((s) => ({ reference: s.reference }));
}

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/shipments/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Shipment ${reference}` };
}

export default async function ShipmentDetailPage({
  params,
}: PageProps<"/dashboard/shipments/[reference]">) {
  const { reference } = await params;
  const shipment = SHIPMENTS.find((s) => s.reference === reference);
  if (!shipment) notFound();

  const facility = DESTRUCTION_FACILITIES.find(
    (f) => f.id === shipment.destinationFacilityId,
  );
  const dispatched = shipment.lines.reduce((a, l) => a + l.dispatchNet, 0);
  const received = shipment.lines.reduce((a, l) => a + (l.receivedNet ?? 0), 0);
  const hasReceipt = shipment.lines.some((l) => l.receivedNet != null);
  const difference = Math.round((received - dispatched) * 10) / 10;
  const toleranceKg =
    Math.round(((dispatched * PROJECT.tolerances.shipmentPercent) / 100) * 10) / 10;
  const aboveTolerance = hasReceipt && Math.abs(difference) > toleranceKg;

  const exceptions = EXCEPTIONS.filter((e) => e.entityId === shipment.reference);
  const evidence = evidenceFor(shipment.reference);

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/shipments"
        backLabel="Shipments"
        title={`Shipment ${shipment.reference}`}
        status={<StatusBadge status={shipment.status} />}
        meta={
          <>
            {shipment.transporter} · {shipment.vehicleReference} · transport document{" "}
            {shipment.transportDocument}
          </>
        }
      />

      {exceptions.filter((e) => e.status !== "Resolved").map((exception) => (
        <Link
          key={exception.id}
          href={`/dashboard/exceptions/${exception.reference}`}
          className="mb-4 flex items-start gap-3 rounded-xl border border-critical/30 bg-critical-muted px-4 py-3 transition-colors hover:bg-critical-muted/70"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-critical"
            strokeWidth={1.5}
          />
          <span className="min-w-0">
            <span className="text-[13px] font-medium">{exception.exceptionType}</span>
            <span className="mt-0.5 block text-[12px] text-muted-foreground">
              {exception.description}
            </span>
          </span>
        </Link>
      ))}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Logistics leg */}
          <Panel title="Consignment" bodyClassName="p-5">
            <div className="flex flex-col gap-2">
              <div className="rounded-lg border bg-background px-4 py-3">
                <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                  Origin
                </p>
                <p className="mt-1 text-[14px]">{shipment.originFacility}</p>
                <p className="mt-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                  {formatDateTime(shipment.dispatchedAt)} · {formatKg(dispatched)} kg
                </p>
              </div>

              <div className="flex justify-center py-1">
                <ArrowDown className="size-4 text-muted-foreground" strokeWidth={1.5} />
              </div>

              <div className="rounded-lg border bg-background px-4 py-3">
                <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                  Destination
                </p>
                <p className="mt-1 text-[14px]">{facility?.name}</p>
                <p className="mt-0.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                  {shipment.receivedAt
                    ? `${formatDateTime(shipment.receivedAt)} · ${formatKg(received)} kg`
                    : "Awaiting receipt"}
                </p>
              </div>
            </div>
          </Panel>

          {/* Per-container reconciliation (spec §20) */}
          <Panel title="Container reconciliation" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b">
                    <th className="px-4 py-2.5 text-left text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                      Container
                    </th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                      Dispatch
                    </th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                      Receipt
                    </th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                      Difference
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shipment.lines.map((line) => {
                    const container = containerById.get(line.containerId);
                    const lineDiff =
                      line.receivedNet != null
                        ? Math.round((line.receivedNet - line.dispatchNet) * 10) / 10
                        : null;
                    return (
                      <tr key={line.containerId} className="border-b last:border-b-0">
                        <td className="px-4 py-3">
                          <Link
                            href={`/dashboard/containers/${container?.code}`}
                            className="font-mono text-[12px] underline-offset-4 hover:underline"
                          >
                            {container?.code}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] tabular-nums">
                          {formatKg(line.dispatchNet)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] tabular-nums">
                          {line.receivedNet != null
                            ? formatKg(line.receivedNet)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px]">
                          {lineDiff != null ? (
                            <Variance value={lineDiff} threshold={toleranceKg} />
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Reconciliation" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[13px] text-muted-foreground">Dispatch weight</dt>
                <dd className="font-mono text-[14px] tabular-nums">
                  {formatKg(dispatched)}
                  <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[13px] text-muted-foreground">Received weight</dt>
                <dd className="font-mono text-[14px] tabular-nums">
                  {hasReceipt ? (
                    <>
                      {formatKg(received)}
                      <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <span className="text-[13px] font-medium">Difference</span>
              <span className="font-mono text-[16px]">
                {hasReceipt ? (
                  <Variance value={difference} threshold={toleranceKg} />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </span>
            </div>

            {aboveTolerance ? (
              <p className="mt-3 flex items-start gap-1.5 text-[12px] text-critical">
                <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                Above tolerance — permitted variance is {formatKg(toleranceKg)} kg (
                {PROJECT.tolerances.shipmentPercent}% of dispatch).
              </p>
            ) : (
              <p className="mt-3 text-[11px] text-muted-foreground">
                Permitted variance {formatKg(toleranceKg)} kg (
                {PROJECT.tolerances.shipmentPercent}% of dispatch).
              </p>
            )}
          </Panel>

          <Panel title="Facility" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Facility" className="col-span-2">
                {facility?.name}
              </Field>
              <Field label="Permit" mono>
                {facility?.permitReference}
              </Field>
              <Field label="Permit expiry">
                {facility ? formatDate(facility.permitExpiry) : "—"}
              </Field>
              <Field label="Technology">{facility?.technology}</Field>
              <Field label="DRE" mono>
                {facility?.dre}%
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Transport documents" bodyClassName="p-4">
            <EvidenceList items={evidence} />
          </Panel>
        </div>
      </div>
    </Page>
  );
}
