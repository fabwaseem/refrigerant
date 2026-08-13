import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, type Database } from "@/db";
import { exception, projectConfig } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { abs, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { ROLE_CONSTRAINTS, roleHasPermission } from "@/lib/auth/permissions";

/**
 * Automatic exception raising.
 *
 * Severity is derived from how far a variance exceeds the *configured* tolerance, not
 * from hard-coded thresholds — plan §9.4 is explicit that a single universal percentage
 * must not be baked in. The band multipliers themselves live in `project_config` so a
 * methodology change is a configuration edit.
 *
 * See LINEAGE_AND_MASS_BALANCE_SPEC §4.4.
 */

export type Severity = "informational" | "warning" | "material" | "blocking";

type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export type ToleranceBands = {
  tolerance: Decimal;
  materialMultiplier: number;
  blockingMultiplier: number;
};

export async function loadToleranceBands(
  tx: Executor,
  projectId: string,
  which: "receipt" | "transfer",
): Promise<ToleranceBands> {
  const [config] = await tx
    .select()
    .from(projectConfig)
    .where(eq(projectConfig.projectId, projectId))
    .limit(1);

  return {
    tolerance: parseDecimal(
      which === "receipt"
        ? (config?.toleranceReceiptKg ?? "0.500")
        : (config?.toleranceTransferKg ?? "0.300"),
    ),
    materialMultiplier: Number(config?.severityMaterialMultiplier ?? "2"),
    blockingMultiplier: Number(config?.severityBlockingMultiplier ?? "5"),
  };
}

/**
 * `≤ T` informational · `≤ 2T` warning · `≤ 5T` material · beyond that blocking.
 *
 * Material and blocking both refuse a reporting-period lock; only blocking refuses the
 * transaction itself.
 */
export function severityFor(variance: Decimal, bands: ToleranceBands): Severity {
  const magnitude = abs(variance);
  if (magnitude <= bands.tolerance) return "informational";

  const material =
    (bands.tolerance * BigInt(Math.round(bands.materialMultiplier * 100))) / 100n;
  if (magnitude <= material) return "warning";

  const blocking =
    (bands.tolerance * BigInt(Math.round(bands.blockingMultiplier * 100))) / 100n;
  if (magnitude <= blocking) return "material";

  return "blocking";
}

/** True when the variance is severe enough to refuse the transaction outright. */
export function blocksTransaction(severity: Severity): boolean {
  return severity === "blocking";
}

/** True when the exception refuses a reporting-period lock while it stays open. */
export function blocksPeriodLock(severity: Severity): boolean {
  return severity === "material" || severity === "blocking";
}

export type RaiseExceptionInput = {
  projectId: string;
  exceptionType: string;
  severity: Severity;
  entityType: string;
  entityId?: string | null;
  entityLabel: string;
  description: string;
  detail?: Record<string, string> | null;
  assignedTo?: string | null;
  actor: { id: string | null; label: string };
};

export async function raiseException(tx: Executor, input: RaiseExceptionInput) {
  const [{ reference }] = (
    await tx.execute(
      sql`SELECT next_reference(${input.projectId}::uuid, 'EX', 5) AS reference`,
    )
  ).rows as unknown as { reference: string }[];

  const [row] = await tx
    .insert(exception)
    .values({
      exceptionReference: reference,
      projectId: input.projectId,
      exceptionType: input.exceptionType,
      severity: input.severity,
      affectedEntityType: input.entityType,
      affectedEntityId: input.entityId ?? null,
      affectedEntityLabel: input.entityLabel,
      description: input.description,
      detail: input.detail ?? null,
      assignedTo: input.assignedTo ?? null,
      status: "open",
    })
    .returning();

  await recordAudit(tx, {
    projectId: input.projectId,
    actor: { id: null, label: "System" },
    action: "exception.raise",
    entityType: input.entityType,
    entityId: input.entityId ?? reference,
    newValue: {
      reference,
      severity: input.severity,
      exceptionType: input.exceptionType,
    },
    reason: input.description,
  });

  return row;
}

/** Formats a variance comparison for the exception's `detail` payload. */
export function varianceDetail(params: {
  expected: Decimal;
  measured: Decimal;
  variance: Decimal;
  tolerance: Decimal;
}): Record<string, string> {
  return {
    Expected: `${formatDecimal(params.expected)} kg`,
    Measured: `${formatDecimal(params.measured)} kg`,
    Difference: `${formatDecimal(params.variance)} kg`,
    Tolerance: `${formatDecimal(params.tolerance)} kg`,
  };
}

export type ResolutionType =
  | "corrected_source_record"
  | "approved_loss"
  | "accepted_with_justification"
  | "voided_transaction";

/**
 * Closing an exception — workflow W9.
 *
 * The project is taken from the **exception row**, never from the caller. Trusting a
 * caller-supplied project id here would let an exception be closed from a project the
 * user has no access to, and audited under the wrong one.
 *
 * Facility and laboratory users may only close an exception as
 * `accepted_with_justification` (role footnote in MVP_WORKFLOW_AND_SCREEN_MAP §2):
 * correcting a source record or voiding a transaction are project-manager decisions.
 */
export async function resolveException(
  access: ProjectAccess,
  exceptionId: string,
  input: { resolutionType: ResolutionType; note: string },
) {
  if (!input.note || input.note.trim().length < 10) {
    throw new Error(
      "Resolving an exception requires a substantive reason — a verifier will read it.",
    );
  }

  const [previous] = await db
    .select()
    .from(exception)
    .where(eq(exception.id, exceptionId))
    .limit(1);

  if (!previous) throw new Error("Unknown exception");
  if (previous.status === "resolved") throw new Error("This exception is already resolved");

  if (previous.projectId !== access.projectId) {
    throw new AuthorizationError("That exception belongs to a different project");
  }
  if (!roleHasPermission(access.role, "exception.resolve")) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "exception.resolve"`,
    );
  }

  const restricted =
    access.role === "facility_operator" || access.role === "laboratory";

  if (restricted && input.resolutionType !== ROLE_CONSTRAINTS.restrictedResolutionType) {
    throw new AuthorizationError(
      `Role "${access.role}" may only close an exception as "accepted with justification"`,
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(exception)
      .set({
        status: "resolved",
        resolutionType: input.resolutionType,
        resolutionNote: input.note,
        resolvedAt: new Date(),
        resolvedBy: access.user.id,
      })
      .where(eq(exception.id, exceptionId))
      .returning();

    await recordAudit(tx, {
      projectId: previous.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "exception.resolve",
      entityType: "exception",
      entityId: exceptionId,
      previousValue: { status: previous.status },
      newValue: { status: "resolved", resolutionType: input.resolutionType },
      reason: input.note,
    });

    return row;
  });
}

/** Puts an exception on someone's desk. Assignment is not a resolution. */
export async function assignException(
  access: ProjectAccess,
  exceptionId: string,
  assigneeUserId: string | null,
) {
  const [previous] = await db
    .select()
    .from(exception)
    .where(eq(exception.id, exceptionId))
    .limit(1);

  if (!previous) throw new Error("Unknown exception");
  if (previous.projectId !== access.projectId) {
    throw new AuthorizationError("That exception belongs to a different project");
  }
  if (!roleHasPermission(access.role, "exception.assign")) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "exception.assign"`,
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(exception)
      .set({
        assignedTo: assigneeUserId,
        status: previous.status === "open" ? "assigned" : previous.status,
      })
      .where(eq(exception.id, exceptionId))
      .returning();

    await recordAudit(tx, {
      projectId: previous.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "exception.assign",
      entityType: "exception",
      entityId: exceptionId,
      previousValue: { assignedTo: previous.assignedTo, status: previous.status },
      newValue: { assignedTo: assigneeUserId, status: row.status },
    });

    return row;
  });
}
