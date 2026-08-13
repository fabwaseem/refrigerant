import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QrCode, Scale, ArrowLeftRight, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  LinkButton,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { LineageGraph } from "@/components/dashboard/lineage-graph";
import { EvidenceList, fromEvidenceRow } from "@/components/dashboard/evidence-list";
import { requireDashboardContext } from "@/server/context";
import {
  containerLineageGraph,
  getContainerByCode,
} from "@/server/queries/containers";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/containers/[code]">): Promise<Metadata> {
  const { code } = await params;
  return { title: `Container ${code}` };
}

export default async function ContainerDetailPage({
  params,
}: PageProps<"/dashboard/containers/[code]">) {
  const { code } = await params;
  const { activeProject } = await requireDashboardContext();

  const container = await getContainerByCode(activeProject.id, code);
  if (!container) notFound();

  const lineage = await containerLineageGraph(activeProject.id, container.id);

  const balance = container.balance;
  const tare = Number(container.tareWeight);
  const capacity = Number(container.maximumCapacity);

  const openExceptions = container.exceptions.filter((e) => e.status !== "resolved");
  const grossWeight = balance > 0 ? balance + tare : tare;
  const fillPercent = capacity > 0 ? Math.min((balance / capacity) * 100, 100) : 0;
  const lastWeighing = container.weighings[0] ?? null;

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/containers"
        backLabel="Containers"
        title={container.containerCode}
        status={
          <StatusBadge
            status={
              openExceptions.length > 0
                ? "Exception"
                : balance <= 0
                  ? "Empty"
                  : humanise(container.status)
            }
          />
        }
        meta={
          <>
            {humanise(container.containerType)}
            {container.serialNumber ? ` · Serial ${container.serialNumber}` : ""} ·{" "}
            {container.location ?? container.holder ?? "Field"}
          </>
        }
        actions={
          <>
            <LinkButton href="/dashboard/movements/new" variant="outline">
              <ArrowLeftRight className="size-3.5" strokeWidth={1.5} />
              Transfer
            </LinkButton>
            <LinkButton href="/dashboard/movements" variant="outline">
              <Scale className="size-3.5" strokeWidth={1.5} />
              Weigh
            </LinkButton>
            <LinkButton href="/dashboard/exceptions" variant="outline">
              <TriangleAlert className="size-3.5" strokeWidth={1.5} />
              Report issue
            </LinkButton>
          </>
        }
      />

      {/* ---------------- Balance summary ---------------- */}
      <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        <div className="bg-card px-4 py-4">
          <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Current balance
          </p>
          <p className="mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums">
            {formatKg(balance)}
            <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">
              kg
            </span>
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Derived from {container.ledger.length} ledger{" "}
            {container.ledger.length === 1 ? "entry" : "entries"}
          </p>
        </div>

        <div className="bg-card px-4 py-4">
          <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Capacity
          </p>
          <p className="mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums">
            {formatKg(capacity)}
            <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">
              kg
            </span>
          </p>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full",
                fillPercent > 90 ? "bg-warning" : "bg-foreground/40",
              )}
              style={{ width: `${fillPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-card px-4 py-4">
          <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Calculated gross
          </p>
          <p className="mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums">
            {formatKg(grossWeight)}
            <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">
              kg
            </span>
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Tare {formatKg(tare)} kg
          </p>
        </div>

        <div className="bg-card px-4 py-4">
          <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Effective GWP
          </p>
          <p className="mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums">
            {container.effectiveGwp || "—"}
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {container.labConfirmed ? "Lab confirmed" : "Source-declared"}
          </p>
        </div>
      </div>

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

      {/* ---------------- Tabs (spec §16.2) ---------------- */}
      <Tabs defaultValue="overview">
        <TabsList className="mb-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="contents">Contents</TabsTrigger>
          <TabsTrigger value="movements">Movements</TabsTrigger>
          <TabsTrigger value="lineage">Lineage</TabsTrigger>
          <TabsTrigger value="evidence">Evidence</TabsTrigger>
          <TabsTrigger value="audit">Audit</TabsTrigger>
        </TabsList>

        {/* Overview */}
        <TabsContent value="overview">
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Container" bodyClassName="p-5">
              <FieldGrid columns={2}>
                <Field label="Container code" mono>
                  {container.containerCode}
                </Field>
                <Field label="Serial" mono>
                  {container.serialNumber ?? "—"}
                </Field>
                <Field label="Type">{humanise(container.containerType)}</Field>
                <Field label="Tare weight" mono>
                  <Quantity value={tare} precise />
                </Field>
                <Field label="Maximum capacity" mono>
                  <Quantity value={capacity} />
                </Field>
                <Field label="Commissioned">
                  {container.commissioningDate
                    ? formatDate(container.commissioningDate)
                    : "—"}
                </Field>
                <Field label="Current holder">
                  {container.holder ?? "In field"}
                </Field>
                <Field label="Last weighed">
                  {lastWeighing
                    ? formatDateTime(lastWeighing.measuredAt.toISOString())
                    : "Not yet weighed"}
                </Field>
              </FieldGrid>
            </Panel>

            <Panel title="QR identity" bodyClassName="p-5">
              <div className="flex items-start gap-5">
                <span className="grid-field flex size-24 shrink-0 items-center justify-center rounded-xl border text-foreground/15">
                  <QrCode className="size-10 text-muted-foreground" strokeWidth={1} />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px]">
                    Scanning this label opens the container record for authorised
                    users.
                  </p>
                  <p className="mt-3 rounded-lg border bg-muted px-3 py-2 font-mono text-[11px] break-all text-muted-foreground">
                    app.cryolith.io/c/{container.qrToken}
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    The payload carries an opaque identifier only — no quantity or
                    project data is encoded in the label.
                  </p>
                </div>
              </div>
            </Panel>
          </div>
        </TabsContent>

        {/* Contents */}
        <TabsContent value="contents">
          <Panel title="Estimated composition" bodyClassName="p-5">
            {container.composition.length === 0 ? (
              <EmptyState
                title="Container is empty"
                detail="No material is currently held in this container."
              />
            ) : (
              <>
                {!container.labConfirmed ? (
                  <p className="mb-4 inline-flex items-center gap-2 rounded-lg bg-warning-muted px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-warning-foreground uppercase ring-1 ring-warning/25 ring-inset dark:text-warning">
                    Source-declared / not lab confirmed
                  </p>
                ) : (
                  <p className="mb-4 inline-flex items-center gap-2 rounded-lg bg-success-muted px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-success-foreground uppercase ring-1 ring-success/25 ring-inset dark:text-success">
                    Laboratory confirmed
                  </p>
                )}

                <ul className="space-y-3">
                  {container.composition.map((component) => {
                    const share =
                      (component.quantity / container.compositionTotal) * 100;
                    return (
                      <li key={component.code}>
                        <div className="flex items-baseline justify-between gap-4">
                          <span className="font-mono text-[13px]">
                            {component.code}
                            <span className="ml-2 text-[11px] text-muted-foreground">
                              GWP {component.gwp}
                            </span>
                          </span>
                          <span className="flex items-baseline gap-3">
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {share.toFixed(1)}%
                            </span>
                            <Quantity
                              value={component.quantity}
                              className="font-mono text-[13px]"
                            />
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-foreground/35"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-5 border-t pt-4 text-[11px] text-muted-foreground">
                  Composition is apportioned by mass fraction from the contributing
                  recovery events along the lineage graph. It is an assumption about
                  mixing, not a measurement, and is superseded by laboratory analysis
                  once a sample from this container is accepted.
                </p>
              </>
            )}
          </Panel>
        </TabsContent>

        {/* Movements — the ledger itself */}
        <TabsContent value="movements">
          <Panel title="Container ledger" bodyClassName="p-0">
            {container.ledger.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No ledger entries"
                  detail="Nothing has entered or left this container yet."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b">
                      {["Date", "Event", "Reference", "In", "Out", "Balance"].map(
                        (heading, i) => (
                          <th
                            key={heading}
                            className={cn(
                              "px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase",
                              i >= 3 ? "text-right" : "text-left",
                            )}
                          >
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {container.ledger.map((line) => (
                      <tr key={line.id} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                          {formatDate(line.occurredAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="block">{humanise(line.eventType)}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {line.counterparty}
                            {line.loss > 0
                              ? ` · ${formatKg(line.loss)} kg loss`
                              : ""}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {line.href ? (
                            <Link
                              href={line.href}
                              className="underline-offset-4 hover:underline"
                            >
                              {line.reference}
                            </Link>
                          ) : (
                            line.reference
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {line.direction === "in" ? (
                            <span className="text-success">
                              +{formatKg(line.quantity)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                          {line.direction === "out" ? (
                            <span>−{formatKg(line.quantity + line.loss)}</span>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[12px] font-medium tabular-nums">
                          {formatKg(line.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2">
                      <td
                        colSpan={5}
                        className="px-4 py-3 text-right text-[11px] tracking-[0.06em] text-muted-foreground uppercase"
                      >
                        Calculated balance
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums">
                        {formatKg(balance)}
                        <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                          kg
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Panel>
        </TabsContent>

        {/* Lineage */}
        <TabsContent value="lineage">
          <Panel
            title="Chain of custody"
            bodyClassName="p-4"
            action={
              <span className="text-[12px] text-muted-foreground">
                {lineage.nodes.filter((n) => n.kind === "recovery").length}{" "}
                contributing recoveries
              </span>
            }
          >
            {lineage.nodes.length <= 1 ? (
              <EmptyState
                title="No lineage to display"
                detail="Nothing has been recovered into or transferred through this container yet."
              />
            ) : (
              <LineageGraph
                nodes={lineage.nodes}
                edges={lineage.edges}
                focusId={container.id}
              />
            )}
          </Panel>
        </TabsContent>

        {/* Evidence */}
        <TabsContent value="evidence">
          <Panel title="Attached evidence" bodyClassName="p-4">
            <EvidenceList items={container.evidence.map(fromEvidenceRow)} />
          </Panel>
        </TabsContent>

        {/* Audit */}
        <TabsContent value="audit">
          <Panel title="Audit trail" bodyClassName="p-0">
            {container.audit.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No audit events"
                  detail="No changes have been recorded against this container."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {container.audit.map((event) => (
                  <li key={event.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(event.occurredAt.toISOString())}
                      </span>
                      <span className="text-[13px] font-medium">
                        {event.actorLabel}
                      </span>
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
        </TabsContent>
      </Tabs>
    </Page>
  );
}
