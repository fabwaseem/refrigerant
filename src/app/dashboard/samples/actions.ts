"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labAnalysis, sample } from "@/db/schema";
import { requirePermission } from "@/lib/auth/session";
import {
  acceptAnalysis,
  advanceSample,
  createSample,
  rejectAnalysis,
  submitAnalysis,
  type AnalysisComponentInput,
  type CustodyState,
} from "@/server/sampling";

/**
 * Server actions for the sampling workflow.
 *
 * Transport boundary only: resolve the session, check the permission, hand a verified
 * `ProjectAccess` to the service — which checks it again.
 */

export type ActionResult =
  | { ok: true; message: string; reference?: string }
  | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  return {
    ok: false,
    error:
      error instanceof Error ? error.message : "Something went wrong. Nothing was saved.",
  };
}

async function projectOfSample(sampleId: string): Promise<string> {
  const [row] = await db
    .select({ projectId: sample.projectId })
    .from(sample)
    .where(eq(sample.id, sampleId))
    .limit(1);
  if (!row) throw new Error("Unknown sample");
  return row.projectId;
}

async function projectOfAnalysis(analysisId: string): Promise<string> {
  const [row] = await db
    .select({ projectId: sample.projectId })
    .from(labAnalysis)
    .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
    .where(eq(labAnalysis.id, analysisId))
    .limit(1);
  if (!row) throw new Error("Unknown analysis");
  return row.projectId;
}

function revalidateSample(reference?: string) {
  revalidatePath("/dashboard/samples");
  if (reference) revalidatePath(`/dashboard/samples/${reference}`);
  /* A withdrawal changes a container balance, and an accepted result changes whether
     its composition is lab-confirmed. */
  revalidatePath("/dashboard/containers");
}

export type CreateSampleActionInput = {
  projectId: string;
  sourceContainerId: string;
  sampleQuantity?: string;
  sampledAt: string;
  samplingMethod?: string;
  sealReference: string;
  laboratoryOrganisationId?: string;
};

export async function createSampleAction(
  input: CreateSampleActionInput,
): Promise<ActionResult> {
  try {
    const access = await requirePermission(input.projectId, "sample.create");
    const record = await createSample(access, {
      projectId: input.projectId,
      sourceContainerId: input.sourceContainerId,
      sampleQuantity: input.sampleQuantity || null,
      sampledAt: new Date(input.sampledAt),
      samplingMethod: input.samplingMethod || null,
      sealReference: input.sealReference,
      laboratoryOrganisationId: input.laboratoryOrganisationId || null,
    });

    revalidateSample(record.sampleReference);
    return {
      ok: true,
      message: `Sample ${record.sampleReference} registered`,
      reference: record.sampleReference,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function advanceSampleAction(
  sampleId: string,
  to: CustodyState,
): Promise<ActionResult> {
  try {
    const projectId = await projectOfSample(sampleId);
    const access = await requirePermission(projectId, "sample.create");
    const record = await advanceSample(access, sampleId, to);

    revalidateSample(record.sampleReference);
    return { ok: true, message: `${record.sampleReference} marked ${to.replace("_", " ")}` };
  } catch (error) {
    return toResult(error);
  }
}

export type SubmitAnalysisActionInput = {
  sampleId: string;
  laboratoryOrganisationId?: string;
  laboratoryReportNumber?: string;
  analysisDate?: string;
  analysisMethod?: string;
  accreditationStatus?: string;
  components: AnalysisComponentInput[];
  moistureResultPpm?: string;
  residueResultPercent?: string;
  deviations?: string;
};

export async function submitAnalysisAction(
  input: SubmitAnalysisActionInput,
): Promise<ActionResult & { effectiveGwp?: string; eligibleMassPercent?: string }> {
  try {
    const projectId = await projectOfSample(input.sampleId);
    const access = await requirePermission(projectId, "analysis.submit");

    const row = await submitAnalysis(access, {
      ...input,
      laboratoryOrganisationId: input.laboratoryOrganisationId || null,
      laboratoryReportNumber: input.laboratoryReportNumber || null,
      analysisDate: input.analysisDate || null,
      analysisMethod: input.analysisMethod || null,
      accreditationStatus: input.accreditationStatus || null,
      moistureResultPpm: input.moistureResultPpm || null,
      residueResultPercent: input.residueResultPercent || null,
      deviations: input.deviations || null,
    });

    revalidateSample();
    return {
      ok: true,
      message: `Result v${row.version} recorded`,
      effectiveGwp: row.effectiveGwp ?? undefined,
      eligibleMassPercent: row.eligibleMassPercent ?? undefined,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function acceptAnalysisAction(
  analysisId: string,
  note?: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOfAnalysis(analysisId);
    const access = await requirePermission(projectId, "analysis.accept");
    await acceptAnalysis(access, analysisId, note);

    revalidateSample();
    return { ok: true, message: "Analysis accepted — this composition now supersedes the estimate" };
  } catch (error) {
    return toResult(error);
  }
}

export async function rejectAnalysisAction(
  analysisId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOfAnalysis(analysisId);
    const access = await requirePermission(projectId, "analysis.accept");
    await rejectAnalysis(access, analysisId, reason);

    revalidateSample();
    return { ok: true, message: "Analysis returned to the laboratory" };
  } catch (error) {
    return toResult(error);
  }
}
