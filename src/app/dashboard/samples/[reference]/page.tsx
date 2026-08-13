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
import { StatusBadge } from "@/components/status-badge";
import { EvidenceList, fromEvidenceRow } from "@/components/dashboard/evidence-list";
import { AnalysisForm } from "./analysis-form";
import { AnalysisDecision, CustodyAction } from "./sample-actions";
import { db } from "@/db";
import { projectConfig, refrigerant } from "@/db/schema";
import { requireDashboardContext } from "@/server/context";
import { getSampleByReference } from "@/server/queries/samples";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/samples/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Sample ${reference}` };
}

export default async function SampleDetailPage({
  params,
}: PageProps<"/dashboard/samples/[reference]">) {
  const { reference } = await params;
  const { activeProject, role } = await requireDashboardContext();

  const sample = await getSampleByReference(activeProject.id, reference);
  if (!sample) notFound();

  const [config] = await db
    .select({ tolerance: projectConfig.toleranceCompositionPercent })
    .from(projectConfig)
    .where(eq(projectConfig.projectId, activeProject.id))
    .limit(1);

  const tolerance = Number(config?.tolerance ?? "2.000");

  const current = sample.analyses.find((a) => a.id === sample.currentAnalysisId) ?? null;
  const superseded = sample.analyses.filter((a) => a.id !== sample.currentAnalysisId);

  const compositionTotal =
    current?.components.reduce((sum, c) => sum + c.concentrationPercent, 0) ?? 0;
  const reconciles = Math.abs(compositionTotal - 100) <= tolerance;

  const canSubmitResult =
    roleHasPermission(role, "analysis.submit") &&
    (sample.status === "at_lab" || sample.status === "analysed") &&
    current?.resultStatus !== "accepted";

  const species = canSubmitResult
    ? await db
        .select({
          id: refrigerant.id,
          code: refrigerant.refrigerantCode,
          gwp: refrigerant.gwp,
          eligible: refrigerant.eligible,
        })
        .from(refrigerant)
    : [];

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/samples"
        backLabel="Samples"
        title={`Sample ${sample.sampleReference}`}
        status={<StatusBadge status={humanise(sample.status)} />}
        meta={
          <>
            Sampled {formatDate(sample.sampledAt.toISOString())} by{" "}
            {sample.sampledByName ?? "—"} · source{" "}
            {sample.containerCode ? (
              <Link
                href={`/dashboard/containers/${sample.containerCode}`}
                className="underline-offset-4 hover:underline"
              >
                {sample.containerCode}
              </Link>
            ) : (
              "—"
            )}
          </>
        }
        actions={
          <CustodyAction
            sampleId={sample.id}
            status={sample.status}
            canAct={roleHasPermission(role, "sample.create")}
          />
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Sampling" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Sample reference" mono>
                {sample.sampleReference}
              </Field>
              <Field label="Seal reference" mono>
                {sample.sealReference ?? "—"}
              </Field>
              <Field label="Sampling method">{sample.samplingMethod ?? "—"}</Field>
              <Field label="Sampled by">{sample.sampledByName ?? "—"}</Field>
              <Field label="Sampled at">
                {formatDateTime(sample.sampledAt.toISOString())}
              </Field>
              <Field label="Mass drawn" mono>
                {sample.sampleQuantity
                  ? `${formatKg(Number(sample.sampleQuantity), true)} kg`
                  : "Not measured"}
              </Field>
              <Field label="Laboratory" className="col-span-2">
                {sample.laboratory ?? "Not yet assigned"}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Composition" bodyClassName="p-5">
            {!current ? (
              <EmptyState
                title="Analysis outstanding"
                detail="The laboratory has not yet returned a result. Destruction batches drawing on this material cannot be finalised until it does."
              />
            ) : (
              <>
                <p
                  className={
                    current.resultStatus === "accepted"
                      ? "mb-4 inline-flex items-center gap-2 rounded-lg bg-success-muted px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-success-foreground uppercase ring-1 ring-success/25 ring-inset dark:text-success"
                      : "mb-4 inline-flex items-center gap-2 rounded-lg bg-warning-muted px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-warning-foreground uppercase ring-1 ring-warning/25 ring-inset dark:text-warning"
                  }
                >
                  {current.resultStatus === "accepted"
                    ? "Accepted — supersedes the apportioned estimate"
                    : `Result ${humanise(current.resultStatus)} — not yet the project's answer`}
                </p>

                <ul className="space-y-3">
                  {current.components.map((component) => (
                    <li key={component.speciesCode}>
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-mono text-[13px]">
                          {component.speciesCode}
                          <span className="ml-2 text-[11px] text-muted-foreground">
                            {component.gwp == null
                              ? "unidentified · not creditable"
                              : `GWP ${component.gwp.toLocaleString("en-GB")}${component.eligible ? "" : " · ineligible"}`}
                          </span>
                        </span>
                        <span className="font-mono text-[13px] tabular-nums">
                          {component.concentrationPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={
                            component.eligible
                              ? "h-full rounded-full bg-foreground/35"
                              : "h-full rounded-full bg-muted-foreground/25"
                          }
                          style={{ width: `${component.concentrationPercent}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex items-center justify-between border-t pt-4">
                  <span className="flex items-center gap-1.5 text-[13px]">
                    {reconciles ? (
                      <Check className="size-4 text-success" strokeWidth={2} />
                    ) : (
                      <TriangleAlert className="size-4 text-warning" strokeWidth={1.75} />
                    )}
                    Composition total
                  </span>
                  <span className="font-mono text-[15px] font-medium tabular-nums">
                    {compositionTotal.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Must reconcile to 100% within ±{tolerance}% project tolerance.
                </p>
              </>
            )}
          </Panel>

          {canSubmitResult ? (
            <AnalysisForm
              sampleId={sample.id}
              tolerance={tolerance}
              isRevision={Boolean(current)}
              species={species.map((s) => ({
                id: s.id,
                code: s.code,
                gwp: Number(s.gwp),
                eligible: s.eligible,
              }))}
            />
          ) : null}

          {superseded.length > 0 ? (
            <Panel title="Previous results" bodyClassName="p-0">
              <ul className="divide-y">
                {superseded.map((analysis) => (
                  <li key={analysis.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="flex items-baseline gap-2">
                        <span className="font-mono text-[12px] font-medium">
                          v{analysis.version}
                        </span>
                        <StatusBadge
                          status={humanise(analysis.resultStatus)}
                          dot={false}
                        />
                        <span className="text-[12px] text-muted-foreground">
                          {analysis.laboratoryReportNumber ?? "no report number"}
                        </span>
                      </span>
                      <span className="font-mono text-[12px] tabular-nums">
                        GWP {Number(analysis.effectiveGwp ?? 0).toLocaleString("en-GB")}
                        <span className="ml-2 text-muted-foreground">
                          {Number(analysis.eligibleMassPercent ?? 0).toFixed(1)}% eligible
                        </span>
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {analysis.components
                        .map(
                          (c) => `${c.speciesCode} ${c.concentrationPercent.toFixed(1)}%`,
                        )
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
                Revisions never edit a result in place. Every version is retained so a
                verifier re-running an earlier report reaches the same numbers it did.
              </p>
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {current ? (
            <>
              <Panel title="Analysis" bodyClassName="p-5">
                <FieldGrid columns={2}>
                  <Field label="Version" mono>
                    v{current.version}
                  </Field>
                  <Field label="Report number" mono>
                    {current.laboratoryReportNumber ?? "—"}
                  </Field>
                  <Field label="Analysed">
                    {current.analysisDate ? formatDate(current.analysisDate) : "—"}
                  </Field>
                  <Field label="Method">{current.analysisMethod ?? "—"}</Field>
                  <Field label="Accreditation" className="col-span-2">
                    {current.accreditationStatus ?? "Not recorded"}
                  </Field>
                  <Field label="Effective GWP" mono>
                    {Number(current.effectiveGwp ?? 0).toLocaleString("en-GB")}
                  </Field>
                  <Field label="Eligible mass" mono>
                    {Number(current.eligibleMassPercent ?? 0).toFixed(1)}%
                  </Field>
                  <Field label="Moisture" mono>
                    {current.moistureResultPpm
                      ? `${Number(current.moistureResultPpm)} ppm`
                      : "—"}
                  </Field>
                  <Field label="Residue" mono>
                    {current.residueResultPercent
                      ? `${Number(current.residueResultPercent)}%`
                      : "—"}
                  </Field>
                  {current.deviations ? (
                    <Field label="Deviations" className="col-span-2">
                      {current.deviations}
                    </Field>
                  ) : null}
                  {current.acceptedAt ? (
                    <Field label="Accepted" className="col-span-2">
                      {formatDateTime(current.acceptedAt.toISOString())}
                    </Field>
                  ) : null}
                </FieldGrid>
              </Panel>

              {current.resultStatus === "submitted" ? (
                <Panel title="Quality review" bodyClassName="p-5">
                  <p className="mb-4 text-[12px] leading-relaxed text-muted-foreground">
                    Accepting makes this composition the project&rsquo;s answer for
                    everything downstream of this container. The laboratory report must
                    be attached first.
                  </p>
                  <AnalysisDecision
                    analysisId={current.id}
                    canAct={roleHasPermission(role, "analysis.accept")}
                  />
                </Panel>
              ) : null}
            </>
          ) : (
            <Panel title="Next step" bodyClassName="p-5">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {sample.status === "at_lab"
                  ? "Awaiting the laboratory result. The composition rows and the report must both be entered before the analysis can be accepted."
                  : sample.status === "in_transit"
                    ? "In transit to the laboratory. Confirm arrival once it is received."
                    : "This sample has been drawn but not yet dispatched to a laboratory."}
              </p>
            </Panel>
          )}

          <Panel title="Evidence" bodyClassName="p-4">
            <EvidenceList items={sample.evidence.map(fromEvidenceRow)} />
          </Panel>

          <Panel title="Chain of custody" bodyClassName="p-0">
            {sample.audit.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No recorded events"
                  detail="Nothing has been recorded against this sample yet."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {sample.audit.map((event) => (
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
      </div>
    </Page>
  );
}
