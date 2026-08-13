import { auditEvent } from "@/db/schema";
import { db, type Database } from "@/db";

/**
 * Audit trail.
 *
 * Plan §12 and REQ-70. Two rules make this useful rather than decorative:
 *
 *  1. Audit rows are written **inside** the same transaction as the change they
 *     describe. A separate write can fail on its own and leave a change unrecorded,
 *     which is precisely the situation an auditor is looking for.
 *  2. The table is insert-only at the database level (`drizzle/guards/001`), so this
 *     module offers no update or delete.
 */

/** Anything that can execute a query — the pool, or an open transaction. */
type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export type AuditActor = {
  id: string | null;
  /** Preserved verbatim so history reads correctly if the account is later removed. */
  label: string;
  ipAddress?: string | null;
  userAgent?: string | null;
};

export type AuditInput = {
  projectId?: string | null;
  actor: AuditActor;
  /** Dotted action name matching the permission vocabulary, e.g. `movement.post`. */
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
};

export async function recordAudit(tx: Executor, input: AuditInput): Promise<void> {
  await tx.insert(auditEvent).values({
    projectId: input.projectId ?? null,
    actorUserId: input.actor.id,
    actorLabel: input.actor.label,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    previousValue: input.previousValue ?? null,
    newValue: input.newValue ?? null,
    reason: input.reason ?? null,
    ipAddress: input.actor.ipAddress ?? null,
    userAgent: input.actor.userAgent ?? null,
  });
}

/** Convenience for actions that are not already inside a transaction. */
export async function recordAuditStandalone(input: AuditInput): Promise<void> {
  await recordAudit(db, input);
}

/**
 * Reduces a before/after pair to only the fields that actually changed, so the audit
 * row stores a diff rather than two full copies of the record.
 */
export function diffFields<T extends Record<string, unknown>>(
  before: T | null | undefined,
  after: T | null | undefined,
): { previous: Partial<T>; next: Partial<T> } {
  if (!before) return { previous: {}, next: (after ?? {}) as Partial<T> };
  if (!after) return { previous: before as Partial<T>, next: {} };

  const previous: Partial<T> = {};
  const next: Partial<T> = {};

  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[key];
    const b = after[key];
    if (!Object.is(a, b) && JSON.stringify(a) !== JSON.stringify(b)) {
      previous[key as keyof T] = a as T[keyof T];
      next[key as keyof T] = b as T[keyof T];
    }
  }

  return { previous, next };
}

/** Actions whose audit rows always require a reason (plan §3.5). */
export const REASON_REQUIRED_ACTIONS = new Set([
  "recovery.void",
  "movement.reverse",
  "movement.void",
  "period.unlock",
  "destruction.unlock",
  "exception.resolve",
  "project.configure",
]);

export function assertReasonProvided(action: string, reason?: string | null): void {
  if (REASON_REQUIRED_ACTIONS.has(action) && (!reason || reason.trim().length < 10)) {
    throw new Error(
      `Action "${action}" requires a substantive reason — a verifier will read it.`,
    );
  }
}
