import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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
import { EvidenceList } from "@/components/dashboard/evidence-list";
import {
  ORGANISATIONS,
  PROJECT,
  SAMPLES,
  containerById,
  evidenceFor,
} from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/format";

export async function generateStaticParams() {
  return SAMPLES.map((s) => ({ reference: s.reference }));
}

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
  const sample = SAMPLES.find((s) => s.reference === reference);
  if (!sample) notFound();

  const container = containerById.get(sample.containerId);
  const lab = ORGANISATIONS.find((o) => o.id === sample.laboratoryId);
  const analysis = sample.analysis;
  const evidence = evidenceFor(sample.reference);

  const compositionTotal = analysis
    ? analysis.components.reduce((a, c) => a + c.concentration, 0)
    : 0;
  const compositionReconciles =
    Math.abs(compositionTotal - 100) <= PROJECT.tolerances.compositionPercent;

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/samples"
        backLabel="Samples"
        title={`Sample ${sample.reference}`}
        status={<StatusBadge status={sample.status} />}
        meta={
          <>
            Collected {formatDate(sample.collectedAt)} by {sample.collectedBy} ·
            source{" "}
            <Link
              href={`/dashboard/containers/${container?.code}`}
              className="underline-offset-4 hover:underline"
            >
              {container?.code}
            </Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Sampling" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Sample reference" mono>
                {sample.reference}
              </Field>
              <Field label="Seal reference" mono>
                {sample.sealReference}
              </Field>
              <Field label="Sampling method">{sample.method}</Field>
              <Field label="Sampled by">{sample.collectedBy}</Field>
              <Field label="Collected at">{formatDateTime(sample.collectedAt)}</Field>
              <Field label="Laboratory">{lab?.name ?? "Not yet dispatched"}</Field>
            </FieldGrid>
          </Panel>

          <Panel title="Composition" bodyClassName="p-5">
            {!analysis ? (
              <EmptyState
                title="Analysis outstanding"
                detail="The laboratory has not yet returned a result for this sample. Destruction batches drawing on this material cannot be finalised until it does."
              />
            ) : (
              <>
                <ul className="space-y-3">
                  {analysis.components.map((component) => (
                    <li key={component.species}>
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-mono text-[13px]">
                          {component.species}
                          <span className="ml-2 text-[11px] text-muted-foreground">
                            GWP {component.gwp}
                          </span>
                        </span>
                        <span className="font-mono text-[13px] tabular-nums">
                          {component.concentration.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-foreground/35"
                          style={{ width: `${component.concentration}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex items-center justify-between border-t pt-4">
                  <span className="flex items-center gap-1.5 text-[13px]">
                    {compositionReconciles ? (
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
                  Must reconcile to 100% within ±
                  {PROJECT.tolerances.compositionPercent}% project tolerance.
                </p>
              </>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {analysis ? (
            <>
              <Panel title="Analysis" bodyClassName="p-5">
                <FieldGrid columns={2}>
                  <Field label="Report number" mono>
                    {analysis.reportNumber}
                  </Field>
                  <Field label="Analysed">{formatDate(analysis.analysedAt)}</Field>
                  <Field label="Method" className="col-span-2">
                    {analysis.method}
                  </Field>
                  <Field label="Accreditation">
                    {analysis.accredited ? "Accredited" : "Not accredited"}
                  </Field>
                  <Field label="Effective GWP" mono>
                    {analysis.effectiveGwp}
                  </Field>
                  <Field label="Moisture" mono>
                    {analysis.moisturePpm} ppm
                  </Field>
                  <Field label="Residue" mono>
                    {analysis.residuePercent}%
                  </Field>
                  <Field label="Eligible mass" mono className="col-span-2">
                    {analysis.eligibleMassPercent}% of feed
                  </Field>
                </FieldGrid>
              </Panel>

              <Panel title="Laboratory report" bodyClassName="p-4">
                <EvidenceList items={evidence} />
              </Panel>
            </>
          ) : (
            <Panel title="Next step" bodyClassName="p-5">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {sample.status === "At Lab"
                  ? "Awaiting the laboratory result. Once received, the composition rows and report must both be entered before the analysis can be accepted."
                  : "This sample has been collected but not yet dispatched to a laboratory."}
              </p>
            </Panel>
          )}
        </div>
      </div>
    </Page>
  );
}
