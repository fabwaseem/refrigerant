"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { destructionEvent } from "@/db/schema";
import { requirePermission } from "@/lib/auth/session";
import {
  approveDestruction,
  createDestruction,
  lockDestruction,
  recordDestroyed,
} from "@/server/destruction";

/**
 * Server actions for the destruction workflow.
 *
 * These are the highest-consequence writes in the product — approval is what turns a
 * batch into credits — so nothing here decides anything: it resolves the session and
 * lets the service apply every gate.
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

async function projectOf(destructionId: string): Promise<string> {
  const [row] = await db
    .select({ projectId: destructionEvent.projectId })
    .from(destructionEvent)
    .where(eq(destructionEvent.id, destructionId))
    .limit(1);
  if (!row) throw new Error("Unknown destruction event");
  return row.projectId;
}

function revalidateDestruction(reference?: string) {
  revalidatePath("/dashboard/destruction");
  if (reference) revalidatePath(`/dashboard/destruction/${reference}`);
  revalidatePath("/dashboard/containers");
  revalidatePath("/dashboard/shipments");
  revalidatePath("/dashboard");
}

export type CreateDestructionActionInput = {
  projectId: string;
  destructionFacilityId: string;
  shipmentId?: string;
  labAnalysisId?: string;
  destructionDate: string;
  batchReference?: string;
  containerIds: string[];
};

export async function createDestructionAction(
  input: CreateDestructionActionInput,
): Promise<ActionResult> {
  try {
    const access = await requirePermission(input.projectId, "destruction.create");
    const record = await createDestruction(access, {
      projectId: input.projectId,
      destructionFacilityId: input.destructionFacilityId,
      shipmentId: input.shipmentId || null,
      labAnalysisId: input.labAnalysisId || null,
      destructionDate: new Date(input.destructionDate),
      batchReference: input.batchReference || null,
      containerIds: input.containerIds,
    });

    revalidateDestruction(record.destructionReference);
    return {
      ok: true,
      message: `Destruction ${record.destructionReference} created`,
      reference: record.destructionReference,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function recordDestroyedAction(
  destructionId: string,
  input: {
    destroyedQuantity: string;
    certificateReference: string;
    residualQuantity?: string;
  },
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(destructionId);
    const access = await requirePermission(projectId, "destruction.create");
    const record = await recordDestroyed(access, destructionId, {
      destroyedQuantity: input.destroyedQuantity,
      certificateReference: input.certificateReference,
      residualQuantity: input.residualQuantity || null,
    });

    revalidateDestruction(record.destructionReference);
    return { ok: true, message: "Certificate figures recorded" };
  } catch (error) {
    return toResult(error);
  }
}

export async function approveDestructionAction(
  destructionId: string,
  note?: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(destructionId);
    const access = await requirePermission(projectId, "destruction.approve");
    const record = await approveDestruction(access, destructionId, note);

    revalidateDestruction(record.destructionReference);
    return { ok: true, message: `${record.destructionReference} approved` };
  } catch (error) {
    return toResult(error);
  }
}

export async function lockDestructionAction(
  destructionId: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(destructionId);
    const access = await requirePermission(projectId, "destruction.lock");
    const record = await lockDestruction(access, destructionId);

    revalidateDestruction(record.destructionReference);
    return {
      ok: true,
      message: `${record.destructionReference} locked — the database now refuses further edits`,
    };
  } catch (error) {
    return toResult(error);
  }
}
