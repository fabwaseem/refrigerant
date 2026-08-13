import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { MOVEMENTS, PROJECT, containerById } from "@/lib/data";
import { formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export async function generateStaticParams() {
  return MOVEMENTS.map((m) => ({ reference: m.reference }));
}

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/movements/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Movement ${reference}` };
}

export default async function MovementDetailPage({
  params,
}: PageProps<"/dashboard/movements/[reference]">) {
  const { reference } = await params;
  const movement = MOVEMENTS.find((m) => m.reference === reference);
  if (!movement) notFound();

  const sourceTotal = movement.sources.reduce((a, s) => a + s.quantity, 0);
  const destinationTotal = movement.destinations.reduce(
    (a, d) => a + d.quantity,
    0,
  );
  // Variance is what the ledger could not account for after loss is applied.
  const variance =
    Math.round((sourceTotal - destinationTotal - movement.loss) * 10) / 10;
  const reconciled = Math.abs(variance) <= PROJECT.tolerances.transferKg;
  const isTerminal = movement.movementType === "Destruction feed";
  const isLossOnly = movement.destinations.length === 0 && !isTerminal;

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/movements"
        backLabel="Movements"
        title={`Movement ${movement.reference}`}
        status={<StatusBadge status={reconciled ? "Reconciled" : "Unreconciled"} />}
        meta={
          <>
            {movement.movementType} · {formatDateTime(movement.occurredAt)} ·{" "}
            {movement.location}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Panel title="Source containers" bodyClassName="p-0">
            <ul className="divide-y">
              {movement.sources.map((line) => {
                const container = containerById.get(line.containerId);
                return (
                  <li
                    key={line.containerId}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <Link
                        href={`/dashboard/containers/${container?.code}`}
                        className="font-mono text-[13px] font-medium underline-offset-4 hover:underline"
                      >
                        {container?.code}
                      </Link>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">
                        {container?.containerType}
                      </span>
                    </span>
                    <Quantity
                      value={line.quantity}
                      precise
                      className="font-mono text-[14px]"
                    />
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                Source total
              </span>
              <Quantity
                value={sourceTotal}
                precise
                className="font-mono text-[15px] font-medium"
              />
            </div>
          </Panel>

          {isLossOnly ? (
            <Panel title="Adjustment" bodyClassName="p-5">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This event removed material from inventory without a destination
                container. It is recorded as a loss against the source, not as a
                transfer.
              </p>
              {movement.notes ? (
                <p className="mt-3 rounded-lg border bg-muted px-3 py-2 text-[13px]">
                  {movement.notes}
                </p>
              ) : null}
            </Panel>
          ) : (
            <Panel
              title={isTerminal ? "Destruction feed" : "Destination"}
              bodyClassName="p-0"
            >
              {isTerminal ? (
                <div className="px-4 py-4">
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    The full source quantity left the container population and was
                    fed into a destruction batch. It is accounted for by the
                    destruction event rather than by another container.
                  </p>
                </div>
              ) : (
                <ul className="divide-y">
                  {movement.destinations.map((line) => {
                    const container = containerById.get(line.containerId);
                    return (
                      <li
                        key={line.containerId}
                        className="flex items-center justify-between gap-4 px-4 py-3"
                      >
                        <span className="min-w-0">
                          <Link
                            href={`/dashboard/containers/${container?.code}`}
                            className="font-mono text-[13px] font-medium underline-offset-4 hover:underline"
                          >
                            {container?.code}
                          </Link>
                          <span className="mt-0.5 block text-[12px] text-muted-foreground">
                            {container?.containerType} · capacity{" "}
                            {container?.capacity} kg
                          </span>
                        </span>
                        <Quantity
                          value={line.quantity}
                          precise
                          className="font-mono text-[14px]"
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          )}
        </div>

        {/* ---------------- Reconciliation summary (spec §18.1) ---------------- */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel title="Reconciliation" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <SummaryRow label="Source total" value={sourceTotal} />
              {!isTerminal ? (
                <SummaryRow label="Destination" value={destinationTotal} />
              ) : (
                <SummaryRow label="Fed to destruction" value={sourceTotal} />
              )}
              <SummaryRow label="Recorded loss" value={movement.loss} muted />
            </dl>

            <div
              className={cn(
                "mt-4 flex items-center justify-between border-t pt-4",
                reconciled ? "text-success" : "text-critical",
              )}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {reconciled ? (
                  <Check className="size-4" strokeWidth={2} />
                ) : (
                  <TriangleAlert className="size-4" strokeWidth={1.75} />
                )}
                {reconciled ? "Reconciled" : "Variance"}
              </span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {formatKg(Math.abs(variance))}
                <span className="ml-1 text-[11px] font-normal opacity-70">kg</span>
              </span>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Project transfer tolerance is {PROJECT.tolerances.transferKg} kg.
              Inputs must equal outputs plus recorded loss within that band.
            </p>
          </Panel>

          <Panel title="Event" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Type">{movement.movementType}</Field>
              <Field label="Status">{movement.status}</Field>
              <Field label="Operator">{movement.operator}</Field>
              <Field label="Location" className="col-span-2">
                {movement.location}
              </Field>
              <Field label="Posted at" className="col-span-2">
                {formatDateTime(movement.occurredAt)}
              </Field>
            </FieldGrid>

            {movement.notes && !isLossOnly ? (
              <p className="mt-4 border-t pt-4 text-[13px] text-muted-foreground">
                {movement.notes}
              </p>
            ) : null}

            <p className="mt-4 flex items-start gap-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              <ArrowRight className="mt-px size-3 shrink-0" strokeWidth={1.5} />
              Posted movements are immutable. Corrections are made by posting a
              separate reversing transaction, never by editing this record.
            </p>
          </Panel>
        </div>
      </div>
    </Page>
  );
}

function SummaryRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: number;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-mono text-[14px] tabular-nums",
          muted && value > 0 && "text-warning",
        )}
      >
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}
