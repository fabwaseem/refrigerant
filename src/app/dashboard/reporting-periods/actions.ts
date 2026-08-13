"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { reportingPeriod } from "@/db/schema";
import { requireProjectAccess } from "@/lib/auth/session";
import {
  lockPeriod,
  openPeriod,
  submitPeriodForReview,
  unlockPeriod,
} from "@/server/period";

/**
 * Server actions for the period close workflow (W10).
 *
 * Locking is the moment the numbers stop moving, so the refusal path matters as much
 * as the success path: a failed lock returns the blocking checks by name.
 */

export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string; blockers?: string[] };

function toResult(error: unknown): ActionResult {
  return {
    ok: false,
    error:
      error instanceof Error ? error.message : "Something went wrong. Nothing was saved.",
    blockers: (error as { blockers?: string[] })?.blockers,
  };
}

async function accessFor(periodId: string) {
  const [row] = await db
    .select({ projectId: reportingPeriod.projectId })
    .from(reportingPeriod)
    .where(eq(reportingPeriod.id, periodId))
    .limit(1);

  if (!row) throw new Error("Unknown reporting period");
  return requireProjectAccess(row.projectId);
}

function revalidatePeriods() {
  revalidatePath("/dashboard/reporting-periods");
  revalidatePath("/dashboard/mass-balance");
  revalidatePath("/dashboard");
}

export async function openPeriodAction(input: {
  projectId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(input.projectId);
    await openPeriod(access, input);

    revalidatePeriods();
    return { ok: true, message: "Reporting period opened" };
  } catch (error) {
    return toResult(error);
  }
}

export async function submitPeriodAction(periodId: string): Promise<ActionResult> {
  try {
    const access = await accessFor(periodId);
    await submitPeriodForReview(access, periodId);

    revalidatePeriods();
    return { ok: true, message: "Period moved into review" };
  } catch (error) {
    return toResult(error);
  }
}

export async function lockPeriodAction(periodId: string): Promise<ActionResult> {
  try {
    const access = await accessFor(periodId);
    await lockPeriod(access, periodId);

    revalidatePeriods();
    return {
      ok: true,
      message: "Period locked — material records dated inside it are now refused",
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function unlockPeriodAction(
  periodId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const access = await accessFor(periodId);
    await unlockPeriod(access, periodId, reason);

    revalidatePeriods();
    return { ok: true, message: "Period reopened for review" };
  } catch (error) {
    return toResult(error);
  }
}
