import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditEvent,
  collectionPoint,
  container,
  containerWeighing,
  evidenceFile,
  exception,
  organisation,
  refrigerant,
} from "@/db/schema";
import { apportionedComposition, contributingRecoveries, traceBackward } from "@/server/lineage";
import { humanise } from "@/lib/labels";

/**
 * Read models for the container screens.
 *
 * Balances are never selected from a column — every one of them comes from
 * `container_balance()`, which sums the movement ledger. A cached balance that
 * disagreed with the ledger would be indistinguishable from a real discrepancy, and
 * the whole product exists to tell those apart (DATA_MODEL §4.3).
 */

export type ContainerListRow = {
  code: string;
  containerType: string;
  location: string;
  /** Refrigerant label: a single code, "Mixed", or "—". */
  contents: string;
  balance: number;
  capacity: number;
  status: string;
  labConfirmed: boolean;
  hasOpenException: boolean;
};

/**
 * Contents label for every container in one statement.
 *
 * A container that was filled by transfer holds material whose refrigerant is only
 * known further upstream, so this walks the movement graph backwards from every
 * container at once rather than issuing a lineage query per row. The result is a
 * *set* of codes, not an apportionment — the detail page does the weighted version.
 */
async function contentsByContainer(projectId: string): Promise<Map<string, string[]>> {
  const result = await db.execute(sql`
    WITH RECURSIVE reach AS (
      SELECT c.id AS root, c.id AS node, 0 AS depth
      FROM container c
      WHERE c.project_id = ${projectId}::uuid

      UNION

      SELECT r.root, m.source_container_id, r.depth + 1
      FROM reach r
      JOIN material_movement m ON m.destination_container_id = r.node
      JOIN material_event e ON e.id = m.event_id
      WHERE e.status = 'posted'
        AND e.voided_at IS NULL
        AND m.source_container_id IS NOT NULL
        AND r.depth < 32
    )
    SELECT r.root AS "containerId",
           array_agg(DISTINCT g.refrigerant_code) AS codes
    FROM reach r
    JOIN material_movement m
      ON m.destination_container_id = r.node
     AND m.source_container_id IS NULL
    JOIN material_event e ON e.id = m.event_id
     AND e.status = 'posted' AND e.voided_at IS NULL
    JOIN recovery_event rec ON rec.id = m.recovery_event_id
    JOIN refrigerant g ON g.id = rec.refrigerant_id
    GROUP BY r.root
  `);

  return new Map(
    (result.rows as unknown as { containerId: string; codes: string[] }[]).map((row) => [
      row.containerId,
      row.codes,
    ]),
  );
}

export async function listContainers(projectId: string): Promise<ContainerListRow[]> {
  const [rows, contents] = await Promise.all([
    db
      .select({
        id: container.id,
        code: container.containerCode,
        containerType: container.containerType,
        location: collectionPoint.name,
        holder: sql<string | null>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`,
        capacity: container.maximumCapacity,
        status: container.status,
        balance: sql<string>`container_balance(${container.id})`,
        labConfirmed: sql<boolean>`EXISTS (
          SELECT 1 FROM sample s
          JOIN lab_analysis la ON la.sample_id = s.id
          WHERE s.source_container_id = ${container.id}
            AND la.result_status = 'accepted'
        )`,
        hasOpenException: sql<boolean>`EXISTS (
          SELECT 1 FROM ${exception}
          WHERE ${exception.affectedEntityType} = 'container'
            AND ${exception.affectedEntityId} = ${container.id}
            AND ${exception.status} <> 'resolved'
        )`,
      })
      .from(container)
      .leftJoin(collectionPoint, eq(collectionPoint.id, container.currentLocationId))
      .leftJoin(organisation, eq(organisation.id, container.currentHolderOrgId))
      .where(eq(container.projectId, projectId))
      .orderBy(asc(container.containerCode)),
    contentsByContainer(projectId),
  ]);

  return rows.map((row) => {
    const balance = Number(row.balance);
    const codes = contents.get(row.id) ?? [];

    return {
      code: row.code,
      containerType: row.containerType,
      location: row.location ?? row.holder ?? "Field",
      /* An emptied container keeps its history, but describing it by what it used
         to hold would misread as current contents. */
      contents: balance <= 0 ? "—" : codes.length === 1 ? codes[0] : codes.length > 1 ? "Mixed" : "—",
      balance,
      capacity: Number(row.capacity),
      status: row.hasOpenException ? "exception" : balance <= 0 ? "empty" : row.status,
      labConfirmed: Boolean(row.labConfirmed),
      hasOpenException: Boolean(row.hasOpenException),
    };
  });
}

/** One ledger line as the container sees it, with its running balance. */
export type ContainerLedgerLine = {
  id: string;
  occurredAt: string;
  eventType: string;
  reference: string;
  href: string | null;
  counterparty: string;
  direction: "in" | "out";
  quantity: number;
  loss: number;
  balance: number;
};

export async function getContainerByCode(projectId: string, code: string) {
  const [row] = await db
    .select({
      container,
      location: collectionPoint.name,
      holder: sql<string | null>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`,
      balance: sql<string>`container_balance(${container.id})`,
      labConfirmed: sql<boolean>`EXISTS (
        SELECT 1 FROM sample s
        JOIN lab_analysis la ON la.sample_id = s.id
        WHERE s.source_container_id = ${container.id}
          AND la.result_status = 'accepted'
      )`,
    })
    .from(container)
    .leftJoin(collectionPoint, eq(collectionPoint.id, container.currentLocationId))
    .leftJoin(organisation, eq(organisation.id, container.currentHolderOrgId))
    .where(and(eq(container.projectId, projectId), eq(container.containerCode, code)))
    .limit(1);

  if (!row) return null;

  const id = row.container.id;

  const [lines, weighings, exceptions, audit, evidence, composition] = await Promise.all([
    containerLedger(id),
    db
      .select()
      .from(containerWeighing)
      .where(eq(containerWeighing.containerId, id))
      .orderBy(desc(containerWeighing.measuredAt)),
    db
      .select()
      .from(exception)
      .where(
        and(
          eq(exception.affectedEntityType, "container"),
          eq(exception.affectedEntityId, id),
        ),
      )
      .orderBy(desc(exception.detectedAt)),
    db
      .select()
      .from(auditEvent)
      .where(and(eq(auditEvent.entityType, "container"), eq(auditEvent.entityId, id)))
      .orderBy(desc(auditEvent.occurredAt))
      .limit(50),
    db
      .select()
      .from(evidenceFile)
      .where(
        and(
          eq(evidenceFile.entityType, "container"),
          eq(evidenceFile.entityId, id),
          eq(evidenceFile.status, "active"),
        ),
      ),
    apportionedComposition(projectId, id),
  ]);

  /* GWP travels with the refrigerant row rather than a constant, because assessment
     revisions change these numbers and a record must keep the figure that applied
     when it was assessed (REQ-54). */
  const gwps = await db
    .select({ code: refrigerant.refrigerantCode, gwp: refrigerant.gwp })
    .from(refrigerant);
  const gwpByCode = new Map(gwps.map((g) => [g.code, Number(g.gwp)]));

  const parts = composition.map((c) => ({
    code: c.code,
    quantity: Number(c.quantity),
    gwp: gwpByCode.get(c.code) ?? 0,
  }));

  const compositionTotal = parts.reduce((sum, p) => sum + p.quantity, 0);

  return {
    ...row.container,
    location: row.location,
    holder: row.holder,
    balance: Number(row.balance),
    labConfirmed: Boolean(row.labConfirmed),
    ledger: lines,
    weighings,
    exceptions,
    audit,
    evidence,
    composition: parts,
    compositionTotal,
    /** Mass-weighted GWP of the current mixture. Zero when the container is empty. */
    effectiveGwp:
      compositionTotal > 0
        ? Math.round(
            parts.reduce((sum, p) => sum + p.gwp * p.quantity, 0) / compositionTotal,
          )
        : 0,
  };
}

/**
 * Every posted movement line touching this container, in time order, with the
 * running balance recomputed line by line so the reader can follow the arithmetic.
 *
 * The final running total must equal `container_balance()`. That it is derived twice
 * by different routes is the point: the page shows its own working.
 */
async function containerLedger(containerId: string): Promise<ContainerLedgerLine[]> {
  const result = await db.execute(sql`
    SELECT
      m.id                                        AS "id",
      e.occurred_at                               AS "occurredAt",
      e.event_type                                AS "eventType",
      e.event_reference                           AS "eventReference",
      rec.recovery_reference                      AS "recoveryReference",
      m.quantity                                  AS "quantity",
      m.loss_quantity                             AS "lossQuantity",
      (m.destination_container_id = ${containerId}::uuid) AS "inbound",
      other.container_code                        AS "counterparty"
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    LEFT JOIN recovery_event rec ON rec.id = m.recovery_event_id
    LEFT JOIN container other ON other.id = CASE
      WHEN m.destination_container_id = ${containerId}::uuid THEN m.source_container_id
      ELSE m.destination_container_id
    END
    WHERE e.status = 'posted'
      AND e.voided_at IS NULL
      AND (m.source_container_id = ${containerId}::uuid
        OR m.destination_container_id = ${containerId}::uuid)
    ORDER BY e.occurred_at ASC, m.line_number ASC
  `);

  /* `db.execute` returns driver rows, not Drizzle-mapped ones, so a timestamptz can
     arrive as a string. Normalising here rather than trusting the annotation. */
  const rows = result.rows as unknown as {
    id: string;
    occurredAt: string | Date;
    eventType: string;
    eventReference: string;
    recoveryReference: string | null;
    quantity: string;
    lossQuantity: string;
    inbound: boolean;
    counterparty: string | null;
  }[];

  let running = 0;

  return rows.map((row) => {
    const quantity = Number(row.quantity);
    const loss = Number(row.lossQuantity);
    running = Math.round((running + (row.inbound ? quantity : -quantity - loss)) * 1000) / 1000;

    const reference = row.recoveryReference ?? row.eventReference;

    return {
      id: row.id,
      occurredAt: new Date(row.occurredAt).toISOString(),
      eventType: row.eventType,
      reference,
      href: row.recoveryReference
        ? `/dashboard/recoveries/${row.recoveryReference}`
        : `/dashboard/movements/${row.eventReference}`,
      counterparty:
        row.counterparty ??
        (row.inbound ? "Recovered into inventory" : "Left the container population"),
      direction: row.inbound ? "in" : "out",
      quantity,
      loss,
      balance: running,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Lineage graph                                                              */
/* -------------------------------------------------------------------------- */

export type GraphNode = {
  id: string;
  kind: "recovery" | "container" | "shipment" | "destruction";
  label: string;
  sublabel: string;
  quantity: number;
  href?: string;
};

export type GraphEdge = { id: string; source: string; target: string; quantity: number };

/**
 * The backward trace, shaped for the graph component.
 *
 * Nodes come from the real ledger walk in `lineage.ts`, so what is drawn is the same
 * thing the verifier's query returns — not a parallel structure that could disagree.
 */
export async function containerLineageGraph(projectId: string, containerId: string) {
  const [{ edges }, recoveries, containers] = await Promise.all([
    traceBackward(projectId, containerId),
    contributingRecoveries(projectId, containerId),
    db
      .select({
        id: container.id,
        code: container.containerCode,
        containerType: container.containerType,
        balance: sql<string>`container_balance(${container.id})`,
      })
      .from(container)
      .where(eq(container.projectId, projectId)),
  ]);

  const containerById = new Map(containers.map((c) => [c.id, c]));
  const nodes = new Map<string, GraphNode>();
  const graphEdges: GraphEdge[] = [];

  function addContainer(id: string) {
    const record = containerById.get(id);
    if (!record || nodes.has(id)) return;
    nodes.set(id, {
      id,
      kind: "container",
      label: record.code,
      sublabel: humanise(record.containerType),
      quantity: Number(record.balance),
      href: `/dashboard/containers/${record.code}`,
    });
  }

  addContainer(containerId);

  for (const recovery of recoveries) {
    nodes.set(recovery.id, {
      id: recovery.id,
      kind: "recovery",
      label: recovery.reference,
      sublabel: [recovery.refrigerant, recovery.technician].filter(Boolean).join(" · "),
      quantity: Number(recovery.attributedQuantity),
      href: `/dashboard/recoveries/${recovery.reference}`,
    });
  }

  /* `traceBackward` yields a line once per path that reached it, so the same movement
     can come back several times. Deduplicated by movement line, not by event — one
     consolidation event legitimately draws several edges. */
  const seen = new Set<string>();

  for (const edge of edges) {
    const target = edge.destinationContainerId;
    const source = edge.sourceContainerId ?? edge.recoveryEventId;

    /* No source and no recovery behind it: an unattributed adjustment. It has no
       node to originate from, so there is nothing to draw. */
    if (!target || !source) continue;

    const id = `${edge.eventId}:${source}->${target}`;
    if (seen.has(id)) continue;
    seen.add(id);

    addContainer(target);
    if (edge.sourceContainerId) addContainer(edge.sourceContainerId);
    if (!nodes.has(source)) continue;

    graphEdges.push({ id, source, target, quantity: Number(edge.quantity) });
  }

  return { nodes: [...nodes.values()], edges: graphEdges };
}

/* -------------------------------------------------------------------------- */
/* Transfer builder options                                                   */
/* -------------------------------------------------------------------------- */

export type ContainerOptionRow = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
  capacity: number;
  location: string;
};

export async function getContainerOptions(
  projectId: string,
): Promise<ContainerOptionRow[]> {
  const rows = await db
    .select({
      id: container.id,
      code: container.containerCode,
      containerType: container.containerType,
      capacity: container.maximumCapacity,
      location: collectionPoint.name,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .leftJoin(collectionPoint, eq(collectionPoint.id, container.currentLocationId))
    .where(and(eq(container.projectId, projectId), ne(container.status, "closed")))
    .orderBy(asc(container.containerCode));

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    containerType: humanise(row.containerType),
    balance: Number(row.balance),
    capacity: Number(row.capacity),
    location: row.location ?? "Field",
  }));
}
