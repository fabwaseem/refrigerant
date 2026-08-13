import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  collectionPoint,
  exception,
  materialEvent,
  materialMovement,
  projectConfig,
  user as userTable,
} from "@/db/schema";

/**
 * Read models for the movement screens.
 *
 * A movement is an *event* with N lines, so both queries aggregate lines up to the
 * event. Listing the lines individually would show a four-cylinder consolidation as
 * four transfers, which is exactly the reading the ledger design exists to prevent
 * (LINEAGE_AND_MASS_BALANCE_SPEC §3).
 */

export type MovementListRow = {
  reference: string;
  eventType: string;
  occurredAt: string;
  sources: string;
  destination: string;
  quantity: number;
  loss: number;
  operator: string;
  reconciled: boolean;
};

export async function listMovements(projectId: string): Promise<MovementListRow[]> {
  const result = await db.execute(sql`
    SELECT
      e.event_reference AS "reference",
      e.event_type      AS "eventType",
      e.occurred_at     AS "occurredAt",
      COALESCE(e.operator_name, u.name, '—') AS "operator",
      COALESCE(SUM(m.quantity), 0)      AS "quantity",
      COALESCE(SUM(m.loss_quantity), 0) AS "loss",
      COALESCE(
        (SELECT string_agg(DISTINCT src.container_code, ', ' ORDER BY src.container_code)
         FROM material_movement lm
         JOIN container src ON src.id = lm.source_container_id
         WHERE lm.event_id = e.id),
        '—'
      ) AS "sources",
      COALESCE(
        (SELECT string_agg(DISTINCT dst.container_code, ', ' ORDER BY dst.container_code)
         FROM material_movement lm
         JOIN container dst ON dst.id = lm.destination_container_id
         WHERE lm.event_id = e.id),
        '—'
      ) AS "destination",
      EXISTS (
        SELECT 1 FROM exception x
        WHERE x.affected_entity_type = 'material_event'
          AND x.affected_entity_id = e.id
          AND x.status <> 'resolved'
      ) AS "hasException"
    FROM material_event e
    JOIN material_movement m ON m.event_id = e.id
    LEFT JOIN "user" u ON u.id = e.performed_by
    WHERE e.project_id = ${projectId}::uuid
      AND e.status = 'posted'
      AND e.voided_at IS NULL
      AND e.event_type <> 'recovery_input'
    GROUP BY e.id, u.name
    ORDER BY e.occurred_at DESC
  `);

  /* Driver rows, not Drizzle-mapped: a timestamptz may arrive as a string. */
  const rows = result.rows as unknown as {
    reference: string;
    eventType: string;
    occurredAt: string | Date;
    operator: string;
    quantity: string;
    loss: string;
    sources: string;
    destination: string;
    hasException: boolean;
  }[];

  return rows.map((row) => ({
    reference: row.reference,
    eventType: row.eventType,
    occurredAt: new Date(row.occurredAt).toISOString(),
    sources: row.sources,
    destination: row.destination,
    quantity: Number(row.quantity),
    loss: Number(row.loss),
    operator: row.operator,
    /* An event only reaches the ledger balanced — reconciliation happened at post
       time. An open exception against it is what marks it as still in question. */
    reconciled: !row.hasException,
  }));
}

export async function getMovementByReference(projectId: string, reference: string) {
  const [event] = await db
    .select({
      event: materialEvent,
      location: collectionPoint.name,
      performedByName: userTable.name,
    })
    .from(materialEvent)
    .leftJoin(collectionPoint, eq(collectionPoint.id, materialEvent.locationId))
    .leftJoin(userTable, eq(userTable.id, materialEvent.performedBy))
    .where(
      and(
        eq(materialEvent.projectId, projectId),
        eq(materialEvent.eventReference, reference),
      ),
    )
    .limit(1);

  if (!event) return null;

  const lines = await db.execute(sql`
    SELECT
      m.id                    AS "id",
      m.line_number           AS "lineNumber",
      m.quantity              AS "quantity",
      m.loss_quantity         AS "lossQuantity",
      m.loss_reason           AS "lossReason",
      src.container_code      AS "sourceCode",
      src.container_type      AS "sourceType",
      dst.container_code      AS "destinationCode",
      dst.container_type      AS "destinationType",
      dst.maximum_capacity    AS "destinationCapacity"
    FROM material_movement m
    LEFT JOIN container src ON src.id = m.source_container_id
    LEFT JOIN container dst ON dst.id = m.destination_container_id
    WHERE m.event_id = ${event.event.id}::uuid
    ORDER BY m.line_number ASC
  `);

  const [exceptions, audit, config, reversal] = await Promise.all([
    db
      .select()
      .from(exception)
      .where(
        and(
          eq(exception.affectedEntityType, "material_event"),
          eq(exception.affectedEntityId, event.event.id),
        ),
      )
      .orderBy(desc(exception.detectedAt)),
    db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.entityType, "material_event"),
          eq(auditEvent.entityId, event.event.id),
        ),
      )
      .orderBy(desc(auditEvent.occurredAt)),
    db
      .select()
      .from(projectConfig)
      .where(eq(projectConfig.projectId, projectId))
      .limit(1),
    /* If a later correction reverses this event, the detail page must say so —
       otherwise a reader sees numbers that no longer describe inventory. */
    db
      .select({ reference: materialEvent.eventReference })
      .from(materialEvent)
      .where(eq(materialEvent.reversesEventId, event.event.id))
      .limit(1),
  ]);

  return {
    ...event.event,
    location: event.location,
    operator: event.event.operatorName ?? event.performedByName ?? "—",
    lines: lines.rows as unknown as {
      id: string;
      lineNumber: number;
      quantity: string;
      lossQuantity: string;
      lossReason: string | null;
      sourceCode: string | null;
      sourceType: string | null;
      destinationCode: string | null;
      destinationType: string | null;
      destinationCapacity: string | null;
    }[],
    exceptions,
    audit,
    tolerance: Number(config[0]?.toleranceTransferKg ?? "0.300"),
    reversedBy: reversal[0]?.reference ?? null,
  };
}

/** Total loss recorded across every posted event, for the list-page header. */
export async function totalRecordedLoss(projectId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`COALESCE(SUM(${materialMovement.lossQuantity}), 0)` })
    .from(materialMovement)
    .innerJoin(materialEvent, eq(materialEvent.id, materialMovement.eventId))
    .where(
      and(
        eq(materialEvent.projectId, projectId),
        eq(materialEvent.status, "posted"),
        sql`${materialEvent.voidedAt} IS NULL`,
      ),
    );

  return Number(row?.total ?? 0);
}
