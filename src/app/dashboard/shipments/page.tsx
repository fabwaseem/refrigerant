import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Variance } from "@/components/quantity";
import { DESTRUCTION_FACILITIES, PROJECT, SHIPMENTS } from "@/lib/data";
import { formatDate, formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Shipments" };

export default function ShipmentsPage() {
  return (
    <Page>
      <PageHeader
        title="Shipments"
        meta={`${SHIPMENTS.length} consignments to approved destruction facilities`}
        actions={
          <LinkButton href="/dashboard/shipments">
            <Plus className="size-3.5" strokeWidth={1.75} />
            Create shipment
          </LinkButton>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {SHIPMENTS.map((shipment) => {
          const facility = DESTRUCTION_FACILITIES.find(
            (f) => f.id === shipment.destinationFacilityId,
          );
          const dispatched = shipment.lines.reduce((a, l) => a + l.dispatchNet, 0);
          const received = shipment.lines.reduce(
            (a, l) => a + (l.receivedNet ?? 0),
            0,
          );
          const hasReceipt = shipment.lines.some((l) => l.receivedNet != null);
          const difference = hasReceipt ? received - dispatched : 0;
          const toleranceKg = (dispatched * PROJECT.tolerances.shipmentPercent) / 100;

          return (
            <Link
              key={shipment.id}
              href={`/dashboard/shipments/${shipment.reference}`}
              className="group flex flex-col rounded-xl border bg-card p-5 transition-colors duration-200 hover:bg-accent/40"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[15px] font-medium">
                    {shipment.reference}
                  </p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    {shipment.transporter} · {shipment.vehicleReference}
                  </p>
                </div>
                <StatusBadge status={shipment.status} />
              </div>

              <div className="mt-4 flex items-center gap-3 text-[13px]">
                <span className="min-w-0 truncate">{shipment.originFacility}</span>
                <ArrowRight
                  className="size-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                />
                <span className="min-w-0 truncate">{facility?.name}</span>
              </div>

              <dl className="mt-5 grid grid-cols-3 gap-4 border-t pt-4">
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Dispatched
                  </dt>
                  <dd className="mt-1 font-mono text-[14px] tabular-nums">
                    {formatKg(dispatched)}
                    <span className="ml-1 text-[10px] text-muted-foreground">kg</span>
                  </dd>
                  <dd className="text-[11px] text-muted-foreground">
                    {formatDate(shipment.dispatchedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Received
                  </dt>
                  <dd className="mt-1 font-mono text-[14px] tabular-nums">
                    {hasReceipt ? (
                      <>
                        {formatKg(received)}
                        <span className="ml-1 text-[10px] text-muted-foreground">
                          kg
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </dd>
                  <dd className="text-[11px] text-muted-foreground">
                    {shipment.receivedAt ? formatDate(shipment.receivedAt) : "In transit"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    Difference
                  </dt>
                  <dd className="mt-1 font-mono text-[14px]">
                    {hasReceipt ? (
                      <Variance value={difference} threshold={toleranceKg} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </dd>
                  {hasReceipt && Math.abs(difference) > toleranceKg ? (
                    <dd className="text-[11px] text-critical">Above tolerance</dd>
                  ) : null}
                </div>
              </dl>
            </Link>
          );
        })}
      </div>
    </Page>
  );
}
