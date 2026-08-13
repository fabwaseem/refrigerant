import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditEvent, container, exception, shipment } from "@/db/schema";
import { projectMassBalance, periodReadiness } from "@/server/mass-balance";
import { getActivePeriod } from "@/server/queries/periods";

/**
 * The dashboard overview.
 *
 * Every figure here is derived from the same queries the detail screens use, so the
 * headline and the page it links to cannot disagree — a summary computed its own way
 * is a summary that eventually contradicts the record it summarises.
 */

export type FlowStage = {
  label: string;
  quantity: number;
  detail: string;
  unreconciled?: number;
};

export async function projectOverview(projectId: string) {
  const [balance, readiness, period] = await Promise.all([
    projectMassBalance(projectId),
    periodReadiness(projectId),
    getActivePeriod(projectId),
  ]);

  const counts = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM recovery_event WHERE project_id = ${projectId}::uuid) AS "recoveries",
      (SELECT count(*)::int FROM recovery_event
        WHERE project_id = ${projectId}::uuid AND status = 'accepted') AS "accepted",
      (SELECT count(*)::int FROM recovery_event
        WHERE project_id = ${projectId}::uuid AND status IN ('submitted','under_review')) AS "awaitingReview",
      (SELECT count(*)::int FROM container WHERE project_id = ${projectId}::uuid) AS "containers",
      (SELECT count(*)::int FROM sample WHERE project_id = ${projectId}::uuid
        AND status <> 'accepted') AS "openSamples",
      (SELECT count(*)::int FROM destruction_event WHERE project_id = ${projectId}::uuid) AS "destructions",
      (SELECT COALESCE(SUM(l.dispatch_net_weight), 0)
         FROM shipment_line l JOIN shipment s ON s.id = l.shipment_id
        WHERE s.project_id = ${projectId}::uuid AND s.status = 'in_transit') AS "inTransit"
  `);

  const row = counts.rows[0] as Record<string, string | number>;
  const n = (key: string) => Number(row[key] ?? 0);

  /* The chain, stage by stage. Each figure comes from the ledger rather than being
     accumulated as material moves, so a stage cannot drift from what was posted. */
  const flow: FlowStage[] = [
    {
      label: "Recovered",
      quantity: Number(balance.recovered),
      detail: `${n("accepted")} accepted recovery events`,
    },
    {
      label: "Held in containers",
      quantity: Number(balance.held),
      detail: `across ${n("containers")} containers`,
    },
    {
      label: "In transit",
      quantity: Number(row.inTransit ?? 0),
      detail: "dispatched, not yet weighed in",
    },
    {
      label: "Destroyed",
      quantity: Number(balance.destroyed),
      detail: `${n("destructions")} destruction events`,
    },
  ];

  const [openExceptions, recentActivity, inTransitShipments] = await Promise.all([
    db
      .select({
        id: exception.id,
        reference: exception.exceptionReference,
        exceptionType: exception.exceptionType,
        severity: exception.severity,
        entityLabel: exception.affectedEntityLabel,
        description: exception.description,
        detectedAt: exception.detectedAt,
      })
      .from(exception)
      .where(and(eq(exception.projectId, projectId), sql`${exception.status} <> 'resolved'`))
      .orderBy(
        sql`CASE ${exception.severity}
          WHEN 'blocking' THEN 0 WHEN 'material' THEN 1
          WHEN 'warning' THEN 2 ELSE 3 END`,
        desc(exception.detectedAt),
      )
      .limit(4),
    db
      .select({
        id: auditEvent.id,
        occurredAt: auditEvent.occurredAt,
        actor: auditEvent.actorLabel,
        action: auditEvent.action,
        reason: auditEvent.reason,
      })
      .from(auditEvent)
      .where(eq(auditEvent.projectId, projectId))
      .orderBy(desc(auditEvent.occurredAt))
      .limit(6),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(shipment)
      .where(and(eq(shipment.projectId, projectId), eq(shipment.status, "in_transit"))),
  ]);

  /* The fullest containers — where an operator's attention goes first. */
  const inventory = await db
    .select({
      code: container.containerCode,
      capacity: container.maximumCapacity,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(eq(container.projectId, projectId))
    .orderBy(sql`container_balance(${container.id}) DESC`)
    .limit(5);

  return {
    balance,
    readiness,
    period,
    flow,
    counts: {
      recoveries: n("recoveries"),
      accepted: n("accepted"),
      awaitingReview: n("awaitingReview"),
      containers: n("containers"),
      openSamples: n("openSamples"),
      destructions: n("destructions"),
      shipmentsInTransit: Number(inTransitShipments[0]?.n ?? 0),
    },
    openExceptions,
    recentActivity,
    inventory: inventory
      .map((c) => ({
        code: c.code,
        balance: Number(c.balance),
        capacity: Number(c.capacity),
      }))
      .filter((c) => c.balance > 0),
  };
}
