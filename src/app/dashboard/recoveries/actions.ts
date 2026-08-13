"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recoveryEvent } from "@/db/schema";
import { requirePermission } from "@/lib/auth/session";
import {
  acceptRecovery,
  createRecovery,
  rejectRecovery,
  submitRecovery,
  type CreateRecoveryInput,
} from "@/server/recovery";

/**
 * Server actions for the recovery workflow.
 *
 * This is the transport boundary: it resolves the session, checks the permission, and
 * hands a verified `ProjectAccess` to the service. The service re-checks it — a server
 * action is a public HTTP endpoint, so treating it as trusted because the UI called it
 * would be the same mistake as trusting a hidden button.
 */

export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  const message =
    error instanceof Error ? error.message : "Something went wrong. Nothing was saved.";
  return { ok: false, error: message };
}

async function projectOf(recoveryId: string): Promise<string> {
  const [row] = await db
    .select({ projectId: recoveryEvent.projectId })
    .from(recoveryEvent)
    .where(eq(recoveryEvent.id, recoveryId))
    .limit(1);
  if (!row) throw new Error("Unknown recovery");
  return row.projectId;
}

export async function createRecoveryAction(
  input: CreateRecoveryInput,
): Promise<ActionResult & { reference?: string }> {
  try {
    const access = await requirePermission(input.projectId, "recovery.create");
    const record = await createRecovery(access, input);
    revalidatePath("/dashboard/recoveries");
    return { ok: true, message: `Recovery ${record.recoveryReference} created`, reference: record.recoveryReference };
  } catch (error) {
    return toResult(error);
  }
}

export async function submitRecoveryAction(recoveryId: string): Promise<ActionResult> {
  try {
    const projectId = await projectOf(recoveryId);
    const access = await requirePermission(projectId, "recovery.submit");
    const record = await submitRecovery(access, recoveryId);
    revalidatePath("/dashboard/recoveries");
    revalidatePath(`/dashboard/recoveries/${record.recoveryReference}`);
    return { ok: true, message: `${record.recoveryReference} submitted for review` };
  } catch (error) {
    return toResult(error);
  }
}

export async function acceptRecoveryAction(
  recoveryId: string,
  note?: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(recoveryId);
    const access = await requirePermission(projectId, "recovery.review");
    const record = await acceptRecovery(access, recoveryId, note);
    revalidatePath("/dashboard/recoveries");
    revalidatePath(`/dashboard/recoveries/${record.recoveryReference}`);
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: `${record.recoveryReference} accepted and posted to the ledger`,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function rejectRecoveryAction(
  recoveryId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const projectId = await projectOf(recoveryId);
    const access = await requirePermission(projectId, "recovery.review");
    const record = await rejectRecovery(access, recoveryId, reason);
    revalidatePath("/dashboard/recoveries");
    revalidatePath(`/dashboard/recoveries/${record.recoveryReference}`);
    return { ok: true, message: `${record.recoveryReference} returned to the technician` };
  } catch (error) {
    return toResult(error);
  }
}
