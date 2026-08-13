import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { EvidenceList, fromEvidenceRow } from "@/components/dashboard/evidence-list";
import { DispatchPanel, ReceivePanel } from "./shipment-actions";
import { db } from "@/db";
import { projectConfig } from "@/db/schema";
import { requireDashboardContext } from "@/server/context";
import { getShipmentByReference } from "@/server/queries/shipments";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  const { activeProject, role } = await requireDashboardContext();

  const shipment = await getShipmentByReference(activeProject.id, reference);
  if (!shipment) notFound();

  const [config] = await db
    .select({ percent: projectConfig.toleranceShipmentPercent })
    .from(projectConfig)
    .where(eq(projectConfig.projectId, activeProject.id))
    .limit(1);

  const tolerancePercent = Number(config?.percent ?? "0.250");
  const tolerance = (shipment.dispatched * tolerancePercent) / 100;
  const reconciled = shipment.variance != null && Math.abs(shipment.variance) <= tolerance;
  const openExceptions = shipment.exceptions.filter((e) => e.status !== "resolved");

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/shipments"
        backLabel="Shipments"
        title={`Shipment ${shipment.shipmentReference}`}
        status={
          <StatusBadge
            status={openExceptions.length > 0 ? "Exception" : humanise(shipment.status)}
          />
        }
        meta={
          <>
            {shipment.lines.length}{" "}
            {shipment.lines.length === 1 ? "container" : "containers"} ·{" "}
            {formatKg(shipment.dispatched)} kg to{" "}
            {shipment.facility?.facilityName ?? "—"}
          </>
        }
      />

      {openExceptions.length > 0 ? (
        <div className="mb-4 space-y-2">
          {openExceptions.map((exception) => (
            <Link
              key={exception.id}
              href={`/dashboard/exceptions/${exception.exceptionReference}`}
              className="flex items-start gap-3 rounded-xl border border-critical/30 bg-critical-muted px-4 py-3 transition-colors hover:bg-critical-muted/70"
            >
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0 text-critical"
                strokeWidth={1.5}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-medium">
                    {exception.exceptionType}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {exception.exceptionReference}
                  </span>
                  <SeverityBadge severity={humanise(exception.severity)} />
                </span>
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {exception.description}
                </span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Manifest" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b">
                    {["Container", "Type", "Dispatched", "Received", "Variance"].map(
                      (heading, i) => (
                        <th
                          key={heading}
                          className={cn(
                            "px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase",
                            i >= 2 ? "text-right" : "text-left",
                          )}
                        >
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shipment.lines.map((line) => {
                    const delta =
                      line.receivedNet == null
                        ? null
                        : Math.round((line.dispatchNet - line.receivedNet) * 1000) / 1000;

                    return (
                      <tr key={line.id} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/dashboard/containers/${line.code}`}
                            className="font-mono text-[12px] font-medium underline-offset-4 hover:underline"
                          >
                            {line.code}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {humanise(line.containerType)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {formatKg(line.dispatchNet, true)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {line.receivedNet == null ? (
                            <span className="text-muted-foreground/40">—</span>
                          ) : (
                            formatKg(line.receivedNet, true)
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {delta == null ? (
                            <span className="text-muted-foreground/40">—</span>
                          ) : delta === 0 ? (
                            <span className="text-success">0.00</span>
                          ) : (
                            <span className="text-warning">
                              −{formatKg(Math.abs(delta), true)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2">
                    <td
                      colSpan={2}
                      className="px-4 py-3 text-[11px] tracking-[0.06em] text-muted-foreground uppercase"
                    >
                      Total
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] font-medium tabular-nums">
                      {formatKg(shipment.dispatched, true)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] font-medium tabular-nums">
                      {shipment.received == null ? "—" : formatKg(shipment.received, true)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] font-medium tabular-nums">
                      {shipment.variance == null
                        ? "—"
                        : `−${formatKg(Math.abs(shipment.variance), true)}`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>

          {shipment.status === "in_transit" &&
          roleHasPermission(role, "shipment.receive") ? (
            <ReceivePanel
              shipmentId={shipment.id}
              tolerancePercent={tolerancePercent}
              lines={shipment.lines.map((l) => ({
                containerId: l.containerId,
                code: l.code,
                dispatchNet: l.dispatchNet,
              }))}
            />
          ) : null}

          <Panel title="Audit trail" bodyClassName="p-0">
            {shipment.audit.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No recorded events"
                  detail="Nothing has been recorded against this shipment yet."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {shipment.audit.map((event) => (
                  <li key={event.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(event.occurredAt.toISOString())}
                      </span>
                      <span className="text-[13px] font-medium">{event.actorLabel}</span>
                      <span className="font-mono text-[12px] text-muted-foreground">
                        {event.action}
                      </span>
                    </div>
                    {event.reason ? (
                      <p className="mt-1 text-[12px] text-muted-foreground">
                        {event.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Reconciliation" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <SummaryRow label="Dispatched" value={shipment.dispatched} />
              <SummaryRow label="Received" value={shipment.received} />
            </dl>

            <div
              className={cn(
                "mt-4 flex items-center justify-between border-t pt-4",
                shipment.variance == null
                  ? "text-muted-foreground"
                  : reconciled
                    ? "text-success"
                    : "text-critical",
              )}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {shipment.variance == null ? null : reconciled ? (
                  <Check className="size-4" strokeWidth={2} />
                ) : (
                  <TriangleAlert className="size-4" strokeWidth={1.75} />
                )}
                {shipment.variance == null
                  ? "Not yet weighed in"
                  : reconciled
                    ? "Reconciled"
                    : "In-transit loss"}
              </span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {shipment.variance == null
                  ? "—"
                  : `${formatKg(Math.abs(shipment.variance))} kg`}
              </span>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Tolerance is {tolerancePercent}% of the dispatched load —{" "}
              {formatKg(tolerance)} kg here. Any shortfall is booked against the
              container it left, not spread evenly.
            </p>
          </Panel>

          {shipment.status === "draft" && roleHasPermission(role, "shipment.dispatch") ? (
            <DispatchPanel
              shipmentId={shipment.id}
              transportDocumentReference={shipment.transportDocumentReference}
              vehicleReference={shipment.vehicleReference}
            />
          ) : null}

          <Panel title="Consignment" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Reference" mono>
                {shipment.shipmentReference}
              </Field>
              <Field label="Status">{humanise(shipment.status)}</Field>
              <Field label="Destination" className="col-span-2">
                {shipment.facility?.facilityName ?? "—"}
              </Field>
              <Field label="Permit" mono>
                {shipment.facility?.permitReference ?? "—"}
              </Field>
              <Field label="Permit expiry">
                {shipment.facility?.permitExpiry
                  ? formatDate(shipment.facility.permitExpiry)
                  : "—"}
              </Field>
              <Field label="Transporter" className="col-span-2">
                {shipment.transporter ?? "—"}
              </Field>
              <Field label="Transport document" mono>
                {shipment.transportDocumentReference ?? "—"}
              </Field>
              <Field label="Vehicle" mono>
                {shipment.vehicleReference ?? "—"}
              </Field>
              <Field label="Dispatched">
                {shipment.dispatchDate
                  ? formatDateTime(shipment.dispatchDate.toISOString())
                  : "Not yet"}
              </Field>
              <Field label="Received">
                {shipment.receiptDate
                  ? formatDateTime(shipment.receiptDate.toISOString())
                  : "Not yet"}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Evidence" bodyClassName="p-4">
            <EvidenceList items={shipment.evidence.map(fromEvidenceRow)} />
          </Panel>
        </div>
      </div>
    </Page>
  );
}

function SummaryRow({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="font-mono text-[14px] tabular-nums">
        {value == null ? (
          <span className="text-muted-foreground/40">—</span>
        ) : (
          <>
            <Quantity value={value} precise />
            <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
          </>
        )}
      </dd>
    </div>
  );
}
