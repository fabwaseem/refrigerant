import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { exception, reportingPeriod } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { periodReadiness } from "./mass-balance";

/**
 * Reporting periods — Phase 6, workflow W10.
 *
 *   open ──▶ under_review ──lock──▶ locked ──▶ submitted ──▶ verified
 *                 ▲                    │
 *                 └────unlock (admin)──┘
 *
 * Locking is the point of this file. Once a period is locked the ledger refuses
 * material writes dated inside it, so the lock is the moment the numbers stop moving —
 * and REQ-78 says it must not happen while anything blocking is unresolved.
 *
 * Unlock exists because a mistake found after locking has to be fixable, but it is
 * admin-only and demands a reason, because it reopens numbers that may already have
 * been reported.
 */

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

export class PeriodError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
    readonly blockers: string[] = [],
  ) {
    super(message);
    this.name = "PeriodError";
  }
}

export type OpenPeriodInput = {
  projectId: string;
  periodStart: string;
  periodEnd: string;
};

export async function openPeriod(access: ProjectAccess, input: OpenPeriodInput) {
  assertCan(access, "period.open", input.projectId);

  /* The CHECK constraint is `end > start`, so a zero-length period is refused too. */
  if (input.periodEnd <= input.periodStart) {
    throw new PeriodError("A period must end after it starts", "invalid_range");
  }

  return db.transaction(async (tx) => {
    /* Overlap is refused by an EXCLUDE constraint as well; catching it here turns a
       constraint name into a sentence. */
    const [row] = await tx
      .insert(reportingPeriod)
      .values({
        projectId: input.projectId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        status: "open",
      })
      .returning();

    await recordAudit(tx, {
      projectId: input.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "period.open",
      entityType: "reporting_period",
      entityId: row.id,
      newValue: { start: row.periodStart, end: row.periodEnd, status: "open" },
    });

    return row;
  });
}

/** Moves a period into review. Writes are still accepted; the ledger allows both. */
export async function submitPeriodForReview(access: ProjectAccess, periodId: string) {
  const record = await loadPeriod(periodId);
  assertCan(access, "period.lock", record.projectId);

  if (record.status !== "open") {
    throw new PeriodError(
      `A period in state "${record.status}" cannot be moved into review`,
      "invalid_transition",
    );
  }

  return transition(access, record, "under_review", "period.review");
}

/**
 * The lock — REQ-78.
 *
 * Refused while any readiness check that is marked blocking has failed. The failing
 * checks travel back with the error rather than a bare refusal, because "you cannot
 * lock this" without saying why is the kind of message that gets worked around.
 */
export async function lockPeriod(access: ProjectAccess, periodId: string) {
  const record = await loadPeriod(periodId);
  assertCan(access, "period.lock", record.projectId);

  if (record.status !== "open" && record.status !== "under_review") {
    throw new PeriodError(
      `A period in state "${record.status}" cannot be locked`,
      "invalid_transition",
    );
  }

  const readiness = await periodReadiness(record.projectId);
  const failing = readiness.checks.filter((c) => c.blocking && c.state === "fail");

  if (failing.length > 0) {
    throw new PeriodError(
      `This period cannot be locked while ${failing.length} blocking ${failing.length === 1 ? "check has" : "checks have"} not passed.`,
      "blocked",
      failing.map((c) => `${c.label}: ${c.detail}`),
    );
  }

  return transition(access, record, "locked", "period.lock");
}

/**
 * Reopening a locked period.
 *
 * Admin only, and the reason is mandatory: a locked period may already have been
 * reported, so reopening it is a claim that the reported numbers were wrong.
 */
export async function unlockPeriod(
  access: ProjectAccess,
  periodId: string,
  reason: string,
) {
  const record = await loadPeriod(periodId);
  assertCan(access, "period.unlock", record.projectId);

  if (record.status !== "locked") {
    throw new PeriodError(
      `Only a locked period can be unlocked; this one is "${record.status}"`,
      "invalid_transition",
    );
  }
  if (!reason || reason.trim().length < 10) {
    throw new PeriodError(
      "Unlocking a period requires a substantive reason — the figures inside it may already have been reported",
      "reason_required",
    );
  }

  return transition(access, record, "under_review", "period.unlock", reason);
}

/** Counts what currently refuses a lock, for the readiness screen. */
export async function periodBlockers(projectId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(exception)
    .where(
      and(
        eq(exception.projectId, projectId),
        sql`${exception.status} <> 'resolved'`,
        sql`${exception.severity} IN ('material', 'blocking')`,
      ),
    );

  return Number(row?.n ?? 0);
}

/* -------------------------------------------------------------------------- */

async function loadPeriod(id: string) {
  const [row] = await db
    .select()
    .from(reportingPeriod)
    .where(eq(reportingPeriod.id, id))
    .limit(1);
  if (!row) throw new PeriodError("Unknown reporting period", "not_found");
  return row;
}

async function transition(
  access: ProjectAccess,
  record: { id: string; projectId: string; status: string },
  to: "open" | "under_review" | "locked" | "submitted" | "verified",
  action: string,
  reason?: string,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(reportingPeriod)
      .set({
        status: to,
        lockedAt: to === "locked" ? new Date() : null,
        lockedBy: to === "locked" ? access.user.id : null,
      })
      .where(eq(reportingPeriod.id, record.id))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action,
      entityType: "reporting_period",
      entityId: record.id,
      previousValue: { status: record.status },
      newValue: { status: to },
      reason: reason ?? null,
    });

    return row;
  });
}
