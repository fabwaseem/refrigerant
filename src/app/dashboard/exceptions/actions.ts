"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { exception } from "@/db/schema";
import { requireProjectAccess } from "@/lib/auth/session";
import {
  assignException,
  resolveException,
  type ResolutionType,
} from "@/server/exceptions";

/**
 * Server actions for exception handling.
 *
 * The project is read from the exception row rather than taken from the caller, and
 * the service checks it again — closing an exception is a permanent statement about
 * why a discrepancy was acceptable, so it is worth two checks.
 */

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  return {
    ok: false,
    error:
      error instanceof Error ? error.message : "Something went wrong. Nothing was saved.",
  };
}

async function accessFor(exceptionId: string) {
  const [row] = await db
    .select({ projectId: exception.projectId, reference: exception.exceptionReference })
    .from(exception)
    .where(eq(exception.id, exceptionId))
    .limit(1);

  if (!row) throw new Error("Unknown exception");
  return { access: await requireProjectAccess(row.projectId), reference: row.reference };
}

function revalidateException(reference: string) {
  revalidatePath("/dashboard/exceptions");
  revalidatePath(`/dashboard/exceptions/${reference}`);
  /* Resolving a material exception can unblock a period lock. */
  revalidatePath("/dashboard/reporting-periods");
  revalidatePath("/dashboard/mass-balance");
  revalidatePath("/dashboard");
}

export async function resolveExceptionAction(
  exceptionId: string,
  input: { resolutionType: ResolutionType; note: string },
): Promise<ActionResult> {
  try {
    const { access, reference } = await accessFor(exceptionId);
    await resolveException(access, exceptionId, input);

    revalidateException(reference);
    return { ok: true, message: `${reference} resolved` };
  } catch (error) {
    return toResult(error);
  }
}

export async function assignExceptionAction(
  exceptionId: string,
  assigneeUserId: string | null,
): Promise<ActionResult> {
  try {
    const { access, reference } = await accessFor(exceptionId);
    await assignException(access, exceptionId, assigneeUserId);

    revalidateException(reference);
    return {
      ok: true,
      message: assigneeUserId ? `${reference} assigned` : `${reference} unassigned`,
    };
  } catch (error) {
    return toResult(error);
  }
}
