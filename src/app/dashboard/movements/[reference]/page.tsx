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
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { requireDashboardContext } from "@/server/context";
import { getMovementByReference } from "@/server/queries/movements";
import { humanise } from "@/lib/labels";
import { formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  const { activeProject } = await requireDashboardContext();

  const movement = await getMovementByReference(activeProject.id, reference);
  if (!movement) notFound();

  const destinationTotal = movement.lines.reduce(
    (sum, line) => sum + Number(line.quantity),
    0,
  );
  const lossTotal = movement.lines.reduce(
    (sum, line) => sum + Number(line.lossQuantity),
    0,
  );
  /*
   * The ledger cannot hold an unbalanced event: every line debits its source
   * `quantity + loss` and credits its destination `quantity`. So the source total is
   * not a second measurement to reconcile against here — it is the sum of the two
   * columns below, by construction. What is worth showing is the loss the posting
   * recorded, and whether an exception was raised over it.
   */
  const sourceTotal = destinationTotal + lossTotal;
  const openExceptions = movement.exceptions.filter((e) => e.status !== "resolved");
  const reconciled = openExceptions.length === 0;

  const sources = movement.lines.filter((line) => line.sourceCode);
  const destinations = movement.lines.filter((line) => line.destinationCode);
  const isTerminal = movement.eventType === "destruction_feed";
  const isLossOnly = destinations.length === 0 && !isTerminal;

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/movements"
        backLabel="Movements"
        title={`Movement ${movement.eventReference}`}
        status={
          <StatusBadge status={reconciled ? "Reconciled" : "Exception"} />
        }
        meta={
          <>
            {humanise(movement.eventType)} ·{" "}
            {formatDateTime(movement.occurredAt.toISOString())}
            {movement.location ? ` · ${movement.location}` : ""}
          </>
        }
      />

      {movement.reversedBy ? (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-muted px-4 py-3">
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-warning"
            strokeWidth={1.5}
          />
          <p className="text-[13px] text-warning-foreground dark:text-warning">
            This event was reversed by{" "}
            <Link
              href={`/dashboard/movements/${movement.reversedBy}`}
              className="font-mono underline underline-offset-4"
            >
              {movement.reversedBy}
            </Link>
            . The quantities below describe what was originally posted, not current
            inventory.
          </p>
        </div>
      ) : null}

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
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Panel title="Source containers" bodyClassName="p-0">
            {sources.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted-foreground">
                This event has no source container — the material entered the system
                here.
              </p>
            ) : (
              <ul className="divide-y">
                {sources.map((line) => (
                  <li
                    key={line.id}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <Link
                        href={`/dashboard/containers/${line.sourceCode}`}
                        className="font-mono text-[13px] font-medium underline-offset-4 hover:underline"
                      >
                        {line.sourceCode}
                      </Link>
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">
                        {humanise(line.sourceType ?? "")}
                        {Number(line.lossQuantity) > 0
                          ? ` · ${formatKg(Number(line.lossQuantity))} kg recorded as loss`
                          : ""}
                      </span>
                    </span>
                    <Quantity
                      value={Number(line.quantity) + Number(line.lossQuantity)}
                      precise
                      className="font-mono text-[14px]"
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                Released by sources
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
                container. It is recorded against the source, not as a transfer.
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
                    The full source quantity left the container population and was fed
                    into a destruction batch. It is accounted for by the destruction
                    event rather than by another container.
                  </p>
                </div>
              ) : (
                <ul className="divide-y">
                  {destinations.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-4 px-4 py-3"
                    >
                      <span className="min-w-0">
                        <Link
                          href={`/dashboard/containers/${line.destinationCode}`}
                          className="font-mono text-[13px] font-medium underline-offset-4 hover:underline"
                        >
                          {line.destinationCode}
                        </Link>
                        <span className="mt-0.5 block text-[12px] text-muted-foreground">
                          {humanise(line.destinationType ?? "")} · capacity{" "}
                          {formatKg(Number(line.destinationCapacity ?? 0))} kg
                        </span>
                      </span>
                      <Quantity
                        value={Number(line.quantity)}
                        precise
                        className="font-mono text-[14px]"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>

        {/* ---------------- Reconciliation summary (spec §18.1) ---------------- */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel title="Reconciliation" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <SummaryRow label="Released by sources" value={sourceTotal} />
              <SummaryRow
                label={isTerminal ? "Fed to destruction" : "Received"}
                value={destinationTotal}
              />
              <SummaryRow label="Recorded loss" value={lossTotal} muted />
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
                {reconciled ? "Balanced" : "Under investigation"}
              </span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {formatKg(0)}
                <span className="ml-1 text-[11px] font-normal opacity-70">kg</span>
              </span>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              A posted event always balances — inputs equal outputs plus recorded
              loss, enforced by the ledger. The project transfer tolerance of{" "}
              {movement.tolerance} kg decides whether the loss above is accepted
              silently or raises an exception.
            </p>
          </Panel>

          <Panel title="Event" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Type">{humanise(movement.eventType)}</Field>
              <Field label="Status">{humanise(movement.status)}</Field>
              <Field label="Operator">{movement.operator}</Field>
              <Field label="Location" className="col-span-2">
                {movement.location ?? "—"}
              </Field>
              <Field label="Posted at" className="col-span-2">
                {movement.postedAt
                  ? formatDateTime(movement.postedAt.toISOString())
                  : "—"}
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
