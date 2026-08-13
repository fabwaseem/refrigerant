import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  exception,
  reportingPeriod,
  user as userTable,
} from "@/db/schema";
import { periodMovement } from "@/server/mass-balance";

/**
 * Read models for the reporting-period screens.
 *
 * Each period carries its own movement statement, computed from the ledger as-of its
 * boundaries. Opening balances are never stored — see `periodMovement`.
 */

export type PeriodRow = {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  lockedAt: string | null;
  lockedByName: string | null;
  opening: number;
  recovered: number;
  destroyed: number;
  losses: number;
  closing: number;
  reconciles: boolean;
};

export async function listPeriods(projectId: string): Promise<PeriodRow[]> {
  const rows = await db
    .select({
      id: reportingPeriod.id,
      periodStart: reportingPeriod.periodStart,
      periodEnd: reportingPeriod.periodEnd,
      status: reportingPeriod.status,
      lockedAt: reportingPeriod.lockedAt,
      lockedByName: userTable.name,
    })
    .from(reportingPeriod)
    .leftJoin(userTable, eq(userTable.id, reportingPeriod.lockedBy))
    .where(eq(reportingPeriod.projectId, projectId))
    .orderBy(desc(reportingPeriod.periodStart));

  /* Sequential rather than parallel: each statement runs several aggregate queries,
     and a handful of periods is not worth flooding the pool for. */
  const out: PeriodRow[] = [];
  for (const row of rows) {
    const movement = await periodMovement(projectId, row.periodStart, row.periodEnd);
    out.push({
      id: row.id,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      status: row.status,
      lockedAt: row.lockedAt?.toISOString() ?? null,
      lockedByName: row.lockedByName,
      opening: Number(movement.opening),
      recovered: Number(movement.recovered),
      destroyed: Number(movement.destroyed),
      losses: Number(movement.losses),
      closing: Number(movement.closing),
      reconciles: movement.reconciles,
    });
  }

  return out;
}

/** The period a lock action would apply to: the open or in-review one. */
export async function getActivePeriod(projectId: string) {
  const [row] = await db
    .select()
    .from(reportingPeriod)
    .where(
      and(
        eq(reportingPeriod.projectId, projectId),
        sql`${reportingPeriod.status} IN ('open', 'under_review')`,
      ),
    )
    .orderBy(desc(reportingPeriod.periodStart))
    .limit(1);

  return row ?? null;
}

/* -------------------------------------------------------------------------- */
/* Exceptions                                                                 */
/* -------------------------------------------------------------------------- */

const SEVERITY_RANK = sql`CASE ${exception.severity}
  WHEN 'blocking' THEN 0 WHEN 'material' THEN 1
  WHEN 'warning' THEN 2 ELSE 3 END`;

export type ExceptionRow = {
  id: string;
  reference: string;
  exceptionType: string;
  severity: string;
  entityType: string;
  entityLabel: string;
  description: string;
  detectedAt: string;
  status: string;
  assignedToName: string | null;
  blocksPeriodLock: boolean;
};

export async function listExceptions(projectId: string): Promise<ExceptionRow[]> {
  const rows = await db
    .select({
      id: exception.id,
      reference: exception.exceptionReference,
      exceptionType: exception.exceptionType,
      severity: exception.severity,
      entityType: exception.affectedEntityType,
      entityLabel: exception.affectedEntityLabel,
      description: exception.description,
      detectedAt: exception.detectedAt,
      status: exception.status,
      assignedToName: userTable.name,
    })
    .from(exception)
    .leftJoin(userTable, eq(userTable.id, exception.assignedTo))
    .where(eq(exception.projectId, projectId))
    .orderBy(SEVERITY_RANK, desc(exception.detectedAt));

  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    exceptionType: row.exceptionType,
    severity: row.severity,
    entityType: row.entityType,
    entityLabel: row.entityLabel ?? "—",
    description: row.description,
    detectedAt: row.detectedAt.toISOString(),
    status: row.status,
    assignedToName: row.assignedToName,
    /* Material and blocking both refuse a period lock while they stay open. */
    blocksPeriodLock:
      row.status !== "resolved" &&
      (row.severity === "material" || row.severity === "blocking"),
  }));
}

export async function getExceptionByReference(projectId: string, reference: string) {
  const [row] = await db
    .select({
      exception,
      assignedToName: userTable.name,
    })
    .from(exception)
    .leftJoin(userTable, eq(userTable.id, exception.assignedTo))
    .where(
      and(
        eq(exception.projectId, projectId),
        eq(exception.exceptionReference, reference),
      ),
    )
    .limit(1);

  if (!row) return null;

  const [resolver] = row.exception.resolvedBy
    ? await db
        .select({ name: userTable.name })
        .from(userTable)
        .where(eq(userTable.id, row.exception.resolvedBy))
        .limit(1)
    : [];

  const audit = await db
    .select()
    .from(auditEvent)
    .where(
      and(eq(auditEvent.entityType, "exception"), eq(auditEvent.entityId, row.exception.id)),
    )
    .orderBy(desc(auditEvent.occurredAt));

  /* Where the exception points. Built here so the detail page can offer one link
     rather than a raw entity type and uuid. */
  const href = await resolveEntityHref(
    row.exception.affectedEntityType,
    row.exception.affectedEntityId,
  );

  return {
    ...row.exception,
    assignedToName: row.assignedToName,
    resolvedByName: resolver?.name ?? null,
    detail: (row.exception.detail as Record<string, string> | null) ?? null,
    href,
    audit,
  };
}

/**
 * Turns `(entity_type, entity_id)` into a link.
 *
 * The polymorphic pair is deliberately not a foreign key (DATA_MODEL §evidence), so
 * there is no join to follow — one small query per shape instead. Written as literal
 * `sql` templates rather than an interpolated string: the id is a uuid from our own
 * column today, but a lookup table of raw SQL fragments is exactly how that stops
 * being true later.
 */
async function resolveEntityHref(
  entityType: string,
  entityId: string | null,
): Promise<string | null> {
  if (!entityId) return null;

  const query = (() => {
    switch (entityType) {
      case "container":
        return sql`SELECT '/dashboard/containers/' || container_code AS href FROM container WHERE id = ${entityId}::uuid`;
      case "material_event":
        return sql`SELECT '/dashboard/movements/' || event_reference AS href FROM material_event WHERE id = ${entityId}::uuid`;
      case "recovery_event":
        return sql`SELECT '/dashboard/recoveries/' || recovery_reference AS href FROM recovery_event WHERE id = ${entityId}::uuid`;
      case "shipment":
        return sql`SELECT '/dashboard/shipments/' || shipment_reference AS href FROM shipment WHERE id = ${entityId}::uuid`;
      case "sample":
        return sql`SELECT '/dashboard/samples/' || sample_reference AS href FROM sample WHERE id = ${entityId}::uuid`;
      case "destruction_event":
        return sql`SELECT '/dashboard/destruction/' || destruction_reference AS href FROM destruction_event WHERE id = ${entityId}::uuid`;
      default:
        return null;
    }
  })();

  if (!query) return null;

  const result = await db.execute(query);
  return (result.rows[0] as { href: string } | undefined)?.href ?? null;
}

/** Project members who can be assigned an exception. */
export async function getAssignableUsers(projectId: string) {
  const result = await db.execute(sql`
    SELECT u.id, u.name, pm.role
    FROM project_member pm
    JOIN "user" u ON u.id = pm.user_id
    WHERE pm.project_id = ${projectId}::uuid
      AND pm.status = 'active'
      AND pm.role IN ('admin', 'project_manager', 'facility_operator', 'laboratory')
    ORDER BY u.name
  `);

  return result.rows as unknown as { id: string; name: string; role: string }[];
}
