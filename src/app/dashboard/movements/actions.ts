"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { postTransfer, type TransferSource } from "@/server/movements";

/**
 * Server actions for the movement workflow.
 *
 * As with the recovery actions, this is only the transport boundary: it resolves the
 * session and hands a verified `ProjectAccess` to the service, which checks it again.
 * A server action is a public HTTP endpoint — the numbers arriving here are whatever
 * the caller sent, not whatever the form displayed.
 */

export type PostTransferInput = {
  projectId: string;
  sources: TransferSource[];
  destinationContainerId: string;
  receivedQuantity: string;
  occurredAt?: string;
  notes?: string;
  resolution?: "record_loss" | "raise_exception" | null;
  lossReason?: string;
};

export type PostTransferResult =
  | {
      ok: true;
      reference: string;
      variance: string;
      severity: string;
      exceptionReference?: string;
    }
  | { ok: false; error: string };

export async function postTransferAction(
  input: PostTransferInput,
): Promise<PostTransferResult> {
  try {
    const access = await requirePermission(input.projectId, "movement.create");

    const result = await postTransfer({
      access,
      projectId: input.projectId,
      occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
      notes: input.notes ?? null,
      sources: input.sources,
      destinationContainerId: input.destinationContainerId,
      receivedQuantity: input.receivedQuantity,
      resolution: input.resolution ?? null,
      lossReason: input.lossReason ?? null,
    });

    revalidatePath("/dashboard/movements");
    revalidatePath("/dashboard/containers");
    revalidatePath("/dashboard");

    return {
      ok: true,
      reference: result.eventReference,
      variance: result.variance,
      severity: result.severity,
      exceptionReference: result.exceptionReference,
    };
  } catch (error) {
    /* The service's messages are written to be read by an operator — "mass cannot be
       created, check the weights" is more use than a generic failure. */
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Something went wrong. Nothing was posted.",
    };
  }
}
