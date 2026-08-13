import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  container,
  evidenceFile,
  labAnalysis,
  labComponent,
  organisation,
  refrigerant,
  sample,
} from "@/db/schema";

/**
 * Read models for the sampling & laboratory screens.
 *
 * The list carries the *current* analysis only. Superseded versions are kept and are
 * shown on the detail page, because "what did we believe, and when did we change our
 * mind" is the question a verifier asks about a revised result (REQ-58).
 */

const labName = sql<string>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`;

export type SampleListRow = {
  reference: string;
  containerCode: string | null;
  sampledAt: string;
  laboratory: string | null;
  method: string | null;
  seal: string | null;
  status: string;
  effectiveGwp: number | null;
  eligibleMassPercent: number | null;
  analysisStatus: string | null;
};

export async function listSamples(projectId: string): Promise<SampleListRow[]> {
  const rows = await db
    .select({
      reference: sample.sampleReference,
      containerCode: container.containerCode,
      sampledAt: sample.sampledAt,
      laboratory: labName,
      method: sample.samplingMethod,
      seal: sample.sealReference,
      status: sample.status,
      /* The live analysis is the one that is not superseded; ordering by version and
         taking the first keeps a rejected result visible until it is replaced. */
      effectiveGwp: sql<string | null>`(
        SELECT la.effective_gwp FROM ${labAnalysis} la
        WHERE la.sample_id = ${sample.id} AND la.result_status <> 'superseded'
        ORDER BY la.version DESC LIMIT 1
      )`,
      eligibleMassPercent: sql<string | null>`(
        SELECT la.eligible_mass_percent FROM ${labAnalysis} la
        WHERE la.sample_id = ${sample.id} AND la.result_status <> 'superseded'
        ORDER BY la.version DESC LIMIT 1
      )`,
      analysisStatus: sql<string | null>`(
        SELECT la.result_status FROM ${labAnalysis} la
        WHERE la.sample_id = ${sample.id} AND la.result_status <> 'superseded'
        ORDER BY la.version DESC LIMIT 1
      )`,
    })
    .from(sample)
    .leftJoin(container, eq(container.id, sample.sourceContainerId))
    .leftJoin(organisation, eq(organisation.id, sample.laboratoryOrganisationId))
    .where(eq(sample.projectId, projectId))
    .orderBy(desc(sample.sampledAt));

  return rows.map((row) => ({
    reference: row.reference,
    containerCode: row.containerCode,
    sampledAt: row.sampledAt.toISOString(),
    laboratory: row.laboratory ?? null,
    method: row.method,
    seal: row.seal,
    status: row.status,
    effectiveGwp: row.effectiveGwp == null ? null : Number(row.effectiveGwp),
    eligibleMassPercent:
      row.eligibleMassPercent == null ? null : Number(row.eligibleMassPercent),
    analysisStatus: row.analysisStatus,
  }));
}

export async function getSampleByReference(projectId: string, reference: string) {
  const [row] = await db
    .select({
      sample,
      containerCode: container.containerCode,
      containerType: container.containerType,
      laboratory: labName,
    })
    .from(sample)
    .leftJoin(container, eq(container.id, sample.sourceContainerId))
    .leftJoin(organisation, eq(organisation.id, sample.laboratoryOrganisationId))
    .where(and(eq(sample.projectId, projectId), eq(sample.sampleReference, reference)))
    .limit(1);

  if (!row) return null;

  /* Every version, newest first. The detail page shows the live one and keeps the
     superseded ones behind a disclosure rather than discarding them. */
  const analyses = await db
    .select({ analysis: labAnalysis, laboratory: labName })
    .from(labAnalysis)
    .leftJoin(organisation, eq(organisation.id, labAnalysis.laboratoryOrganisationId))
    .where(eq(labAnalysis.sampleId, row.sample.id))
    .orderBy(desc(labAnalysis.version));

  const componentRows =
    analyses.length === 0
      ? []
      : await db
          .select({
            labAnalysisId: labComponent.labAnalysisId,
            speciesCode: labComponent.speciesCode,
            concentrationPercent: labComponent.concentrationPercent,
            gwp: refrigerant.gwp,
            eligible: refrigerant.eligible,
          })
          .from(labComponent)
          .leftJoin(refrigerant, eq(refrigerant.id, labComponent.refrigerantId))
          .where(
            sql`${labComponent.labAnalysisId} IN (${sql.join(
              analyses.map((a) => sql`${a.analysis.id}::uuid`),
              sql`, `,
            )})`,
          )
          .orderBy(desc(labComponent.concentrationPercent));

  const componentsByAnalysis = new Map<string, typeof componentRows>();
  for (const component of componentRows) {
    const list = componentsByAnalysis.get(component.labAnalysisId) ?? [];
    list.push(component);
    componentsByAnalysis.set(component.labAnalysisId, list);
  }

  const [evidence, audit] = await Promise.all([
    /* Chain-of-custody photographs hang off the sample; the laboratory report hangs
       off the analysis. The screen shows one evidence list, so both are collected
       here rather than leaving the report invisible on the page that has to justify
       accepting it (REQ-57). */
    db
      .select()
      .from(evidenceFile)
      .where(
        and(
          eq(evidenceFile.status, "active"),
          sql`(
            (${evidenceFile.entityType} = 'sample' AND ${evidenceFile.entityId} = ${row.sample.id}::uuid)
            OR (${evidenceFile.entityType} = 'lab_analysis' AND ${evidenceFile.entityId} IN (
              SELECT id FROM lab_analysis WHERE sample_id = ${row.sample.id}::uuid
            ))
          )`,
        ),
      ),
    db
      .select()
      .from(auditEvent)
      .where(
        sql`(${auditEvent.entityType} = 'sample' AND ${auditEvent.entityId} = ${row.sample.id})
            OR (${auditEvent.entityType} = 'lab_analysis' AND ${auditEvent.entityId} = ANY(
              SELECT id::text FROM lab_analysis WHERE sample_id = ${row.sample.id}::uuid
            ))`,
      )
      .orderBy(desc(auditEvent.occurredAt)),
  ]);

  return {
    ...row.sample,
    containerCode: row.containerCode,
    containerType: row.containerType,
    laboratory: row.laboratory ?? null,
    analyses: analyses.map((a) => ({
      ...a.analysis,
      laboratory: a.laboratory ?? null,
      components: (componentsByAnalysis.get(a.analysis.id) ?? []).map((c) => ({
        speciesCode: c.speciesCode,
        concentrationPercent: Number(c.concentrationPercent),
        gwp: c.gwp == null ? null : Number(c.gwp),
        eligible: c.eligible,
      })),
    })),
    /** The analysis that currently speaks for this sample, if any. */
    currentAnalysisId:
      analyses.find((a) => a.analysis.resultStatus !== "superseded")?.analysis.id ?? null,
    evidence,
    audit,
  };
}

/** Containers that hold something and can therefore be sampled. */
export async function getSampleableContainers(projectId: string) {
  const rows = await db
    .select({
      id: container.id,
      code: container.containerCode,
      containerType: container.containerType,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(eq(container.projectId, projectId))
    .orderBy(asc(container.containerCode));

  return rows
    .map((row) => ({ ...row, balance: Number(row.balance) }))
    .filter((row) => row.balance > 0);
}

/** Samples whose result is entered but not yet accepted — the QA queue. */
export async function countAnalysesAwaitingReview(projectId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(labAnalysis)
    .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
    .where(
      and(eq(sample.projectId, projectId), eq(labAnalysis.resultStatus, "submitted")),
    );

  return Number(row?.n ?? 0);
}
