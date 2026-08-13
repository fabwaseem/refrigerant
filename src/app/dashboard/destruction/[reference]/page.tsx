import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GitBranch, Lock, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  LinkButton,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { EvidenceList } from "@/components/dashboard/evidence-list";
import { LineageGraph } from "@/components/dashboard/lineage-graph";
import {
  DESTRUCTIONS,
  DESTRUCTION_FACILITIES,
  EXCEPTIONS,
  SAMPLES,
  SHIPMENTS,
  contributingRecoveries,
  containerById,
  destructionFeedContainer,
  evidenceFor,
  lineageFor,
  technicianName,
} from "@/lib/data";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";

export async function generateStaticParams() {
  return DESTRUCTIONS.map((d) => ({ reference: d.reference }));
}

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/destruction/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Destruction ${reference}` };
}

export default async function DestructionDetailPage({
  params,
}: PageProps<"/dashboard/destruction/[reference]">) {
  const { reference } = await params;
  const destruction = DESTRUCTIONS.find((d) => d.reference === reference);
  if (!destruction) notFound();

  const facility = DESTRUCTION_FACILITIES.find(
    (f) => f.id === destruction.facilityId,
  );
  const shipment = SHIPMENTS.find((s) => s.id === destruction.shipmentId);
  const feedContainerId = destructionFeedContainer(destruction.reference);
  const feedContainer = feedContainerId ? containerById.get(feedContainerId) : null;
  const sample = SAMPLES.find((s) => s.containerId === feedContainerId);
  const recoveries = contributingRecoveries(destruction.reference);
  const evidence = evidenceFor(destruction.reference);
  const exceptions = EXCEPTIONS.filter((e) => e.entityId === destruction.reference);
  const lineage = feedContainerId ? lineageFor(feedContainerId) : { nodes: [], edges: [] };

  const locked = destruction.status === "Locked";

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/destruction"
        backLabel="Destruction"
        title={`Destruction ${destruction.reference}`}
        status={
          <>
            <StatusBadge status={destruction.status} />
            {locked ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Lock className="size-3" strokeWidth={1.75} />
                Immutable
              </span>
            ) : null}
          </>
        }
        meta={
          <>
            {facility?.name} · {destruction.batchReference} ·{" "}
            {formatDate(destruction.destroyedAt)}
          </>
        }
        actions={
          feedContainer ? (
            <LinkButton href={`/dashboard/containers/${feedContainer.code}`}>
              <GitBranch className="size-3.5" strokeWidth={1.5} />
              View chain of custody
            </LinkButton>
          ) : undefined
        }
      />

      {exceptions
        .filter((e) => e.status !== "Resolved")
        .map((exception) => (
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
              <span className="text-[13px] font-medium">
                {exception.exceptionType}
              </span>
              <span className="mt-0.5 block text-[12px] text-muted-foreground">
                {exception.description}
              </span>
            </span>
          </Link>
        ))}

      {/* ---------------- Quantity chain ---------------- */}
      <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        {[
          { label: "Feed quantity", value: destruction.feedQuantity },
          { label: "Eligible quantity", value: destruction.eligibleQuantity },
          {
            label: "Destroyed quantity",
            value: destruction.destroyedQuantity,
            tone: "success" as const,
          },
          { label: "Residual", value: destruction.residualQuantity },
        ].map((metric) => (
          <div key={metric.label} className="bg-card px-4 py-4">
            <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
              {metric.label}
            </p>
            <p
              className={`mt-2 font-mono text-[24px] leading-none tracking-tight tabular-nums ${
                metric.tone === "success" ? "text-success" : ""
              }`}
            >
              {formatKg(metric.value)}
              <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">
                kg
              </span>
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Destruction event" bodyClassName="p-5">
            <FieldGrid columns={3}>
              <Field label="Batch reference" mono>
                {destruction.batchReference}
              </Field>
              <Field label="Destruction date">
                {formatDate(destruction.destroyedAt)}
              </Field>
              <Field label="Technology">{facility?.technology}</Field>
              <Field label="Destruction efficiency" mono>
                {destruction.destructionEfficiency}%
              </Field>
              <Field label="Facility DRE" mono>
                {facility?.dre}%
              </Field>
              <Field label="Source shipment" mono>
                {shipment ? (
                  <Link
                    href={`/dashboard/shipments/${shipment.reference}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {shipment.reference}
                  </Link>
                ) : (
                  "—"
                )}
              </Field>
              <Field label="Approved by">{destruction.approvedBy ?? "Not approved"}</Field>
              <Field label="Locked at">
                {destruction.lockedAt ? formatDateTime(destruction.lockedAt) : "—"}
              </Field>
              <Field label="Certificate" mono>
                {destruction.certificateReference ?? (
                  <span className="text-warning">Outstanding</span>
                )}
              </Field>
            </FieldGrid>
          </Panel>

          {/* Backward trace — the verifier's primary question */}
          <Panel
            title="Backward trace"
            bodyClassName="p-4"
            action={
              <span className="text-[12px] text-muted-foreground">
                {recoveries.length} contributing recoveries
              </span>
            }
          >
            {lineage.nodes.length > 1 && feedContainerId ? (
              <LineageGraph
                nodes={lineage.nodes}
                edges={lineage.edges}
                focusId={feedContainerId}
              />
            ) : (
              <p className="py-8 text-center text-[13px] text-muted-foreground">
                No material has been fed to this batch yet.
              </p>
            )}
          </Panel>

          {recoveries.length > 0 ? (
            <Panel
              title="Contributing recovery events"
              bodyClassName="p-0"
              action={
                <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                  {formatKg(recoveries.reduce((a, r) => a + r.quantity, 0))} kg total
                </span>
              }
            >
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b">
                      {["Recovery", "Date", "Technician", "Gas", "Quantity"].map(
                        (heading, i) => (
                          <th
                            key={heading}
                            className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                              i === 4 ? "text-right" : "text-left"
                            }`}
                          >
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {recoveries.map((recovery) => (
                      <tr key={recovery.id} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/dashboard/recoveries/${recovery.reference}`}
                            className="font-mono text-[12px] underline-offset-4 hover:underline"
                          >
                            {recovery.reference}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                          {formatDate(recovery.recoveredAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          {technicianName(recovery.technicianId)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {recovery.refrigerant}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Quantity
                            value={recovery.quantity}
                            className="font-mono text-[12px]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Eligibility basis" bodyClassName="p-5">
            {sample?.analysis ? (
              <>
                <FieldGrid columns={2}>
                  <Field label="Sample" mono>
                    <Link
                      href={`/dashboard/samples/${sample.reference}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {sample.reference}
                    </Link>
                  </Field>
                  <Field label="Report" mono>
                    {sample.analysis.reportNumber}
                  </Field>
                  <Field label="Effective GWP" mono>
                    {sample.analysis.effectiveGwp}
                  </Field>
                  <Field label="Eligible mass" mono>
                    {sample.analysis.eligibleMassPercent}%
                  </Field>
                </FieldGrid>
                <p className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
                  Eligible quantity is the feed quantity multiplied by the eligible
                  mass fraction from the accepted laboratory analysis. Destroyed
                  quantity cannot exceed it.
                </p>
              </>
            ) : (
              <p className="text-[13px] text-warning">
                No accepted laboratory analysis is linked to this batch. Eligible
                quantity cannot be determined and the batch cannot be approved.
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
              <Field label="Validation status">{facility?.validationStatus}</Field>
              <Field label="Validated">
                {facility ? formatDate(facility.validatedAt) : "—"}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Certificate & evidence" bodyClassName="p-4">
            <EvidenceList items={evidence} />
          </Panel>

          {locked ? (
            <div className="flex items-start gap-2.5 rounded-xl border bg-muted px-4 py-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                This batch is locked. It cannot be edited directly — any correction
                requires a controlled reversal that is itself recorded in the audit
                trail.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
