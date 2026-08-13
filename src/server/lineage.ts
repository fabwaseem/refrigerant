import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { addAll, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";

/**
 * Lineage engine — LINEAGE_AND_MASS_BALANCE_SPEC §5.
 *
 * The ledger *is* the graph. No denormalised lineage table is maintained, because a
 * second structure can drift from the movement rows and then the two disagree with no
 * tiebreaker.
 *
 * The graph is acyclic in time: an edge always runs from an earlier state to a later
 * one, so a container may appear twice in a chain (T1 → T2 → T1) without ever forming
 * a cycle. Traversal is still depth-limited as a backstop.
 */

const MAX_DEPTH = 32;

export type LineageEdgeRow = {
  eventId: string;
  eventReference: string;
  eventType: string;
  occurredAt: Date;
  sourceContainerId: string | null;
  destinationContainerId: string | null;
  quantity: string;
  lossQuantity: string;
  recoveryEventId: string | null;
};

/**
 * Every posted movement line for a project, ordered in time.
 *
 * `asOf` matters for tracing something that has already left: a destroyed batch is
 * traced from the moment it was fed, and edges after that instant describe a state the
 * material was never in.
 */
async function loadEdges(projectId: string, asOf?: Date): Promise<LineageEdgeRow[]> {
  const cutoff = asOf ? asOf.toISOString() : null;

  const result = await db.execute(sql`
    SELECT
      e.id                        AS "eventId",
      e.event_reference           AS "eventReference",
      e.event_type                AS "eventType",
      e.occurred_at               AS "occurredAt",
      m.source_container_id       AS "sourceContainerId",
      m.destination_container_id  AS "destinationContainerId",
      m.quantity                  AS "quantity",
      m.loss_quantity             AS "lossQuantity",
      m.recovery_event_id         AS "recoveryEventId"
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    WHERE e.project_id = ${projectId}::uuid
      AND e.status = 'posted'
      AND e.voided_at IS NULL
      AND (${cutoff}::timestamptz IS NULL OR e.occurred_at <= ${cutoff}::timestamptz)
    ORDER BY e.occurred_at ASC, m.line_number ASC
  `);

  return result.rows as unknown as LineageEdgeRow[];
}

export type Contribution = {
  /** Recovery event id, or null for material with no recovery behind it. */
  recoveryEventId: string | null;
  quantity: Decimal;
};

export type TraceNode = {
  containerId: string;
  containerCode: string;
  quantity: Decimal;
  depth: number;
};

/**
 * Backward trace — "what contributed to what this container currently holds?"
 *
 * Walks upstream apportioning by mass fraction. When a tank was filled from two
 * cylinders 40/60, five kilograms drawn from it are attributed 2/3.
 *
 * The proportional split is an **assumption**, not a measurement: real refrigerant is
 * not perfectly mixed. That is exactly why laboratory analysis of the destroyed batch
 * supersedes this for eligibility, and why apportioned composition is labelled
 * SOURCE-DECLARED in the UI (spec §5.4).
 */
export type TraceOptions = {
  /**
   * How much to attribute. Defaults to what the container holds now.
   *
   * Required for anything that has already left: a cylinder emptied into a destruction
   * unit holds nothing, so tracing its *current* balance would attribute nothing and
   * the batch would appear to have come from nowhere.
   */
  quantity?: Decimal;
  /** Ignore movements after this instant. */
  asOf?: Date;
};

export async function traceBackward(
  projectId: string,
  containerId: string,
  options: TraceOptions = {},
): Promise<{
  contributions: Contribution[];
  edges: LineageEdgeRow[];
  visited: string[];
}> {
  const edges = await loadEdges(projectId, options.asOf);

  // Everything that ever flowed INTO a given container, in time order.
  const inbound = new Map<string, LineageEdgeRow[]>();
  for (const edge of edges) {
    if (!edge.destinationContainerId) continue;
    const list = inbound.get(edge.destinationContainerId) ?? [];
    list.push(edge);
    inbound.set(edge.destinationContainerId, list);
  }

  const contributions = new Map<string | null, Decimal>();
  const visited = new Set<string>();
  const relevant: LineageEdgeRow[] = [];

  function walk(node: string, share: Decimal, depth: number) {
    if (depth > MAX_DEPTH || share <= 0n) return;
    visited.add(node);

    const arrivals = inbound.get(node) ?? [];
    const total = addAll(arrivals.map((a) => parseDecimal(a.quantity)));
    if (total === 0n) return;

    for (const edge of arrivals) {
      const amount = parseDecimal(edge.quantity);
      if (amount === 0n) continue;

      // This edge's slice of whatever share reached `node`.
      const portion = (share * amount) / total;
      if (portion === 0n) continue;

      relevant.push(edge);

      if (!edge.sourceContainerId) {
        // Entered the system here: a recovery input, or an unattributed adjustment.
        const key = edge.recoveryEventId;
        contributions.set(key, (contributions.get(key) ?? 0n) + portion);
        continue;
      }

      walk(edge.sourceContainerId, portion, depth + 1);
    }
  }

  let share = options.quantity;

  if (share === undefined) {
    const balanceRow = await db.execute(
      sql`SELECT container_balance(${containerId}::uuid, ${options.asOf?.toISOString() ?? null}::timestamptz) AS b`,
    );
    share = parseDecimal((balanceRow.rows[0] as { b: string }).b ?? "0");
  }

  walk(containerId, share, 0);

  return {
    contributions: [...contributions.entries()].map(([recoveryEventId, quantity]) => ({
      recoveryEventId,
      quantity,
    })),
    edges: relevant,
    visited: [...visited],
  };
}

/**
 * Forward trace — "where did the material from this container end up?"
 *
 * Terminates at a destruction feed, a loss, or a container still holding a balance.
 */
export async function traceForward(
  projectId: string,
  containerId: string,
): Promise<{ reached: Map<string, Decimal>; destroyed: Decimal; lost: Decimal }> {
  const edges = await loadEdges(projectId);

  const outbound = new Map<string, LineageEdgeRow[]>();
  for (const edge of edges) {
    if (!edge.sourceContainerId) continue;
    const list = outbound.get(edge.sourceContainerId) ?? [];
    list.push(edge);
    outbound.set(edge.sourceContainerId, list);
  }

  const reached = new Map<string, Decimal>();
  let destroyed = 0n;
  let lost = 0n;

  function walk(node: string, share: Decimal, depth: number) {
    if (depth > MAX_DEPTH || share <= 0n) return;

    const departures = outbound.get(node) ?? [];
    const total = addAll(
      departures.map((d) => parseDecimal(d.quantity) + parseDecimal(d.lossQuantity)),
    );

    if (total === 0n) {
      reached.set(node, (reached.get(node) ?? 0n) + share);
      return;
    }

    for (const edge of departures) {
      const moved = parseDecimal(edge.quantity);
      const loss = parseDecimal(edge.lossQuantity);
      const portion = (share * (moved + loss)) / total;
      if (portion === 0n) continue;

      const lossShare = moved + loss === 0n ? 0n : (portion * loss) / (moved + loss);
      lost += lossShare;

      const movedShare = portion - lossShare;

      if (!edge.destinationContainerId) {
        if (edge.eventType === "destruction_feed") destroyed += movedShare;
        else lost += movedShare;
        continue;
      }

      walk(edge.destinationContainerId, movedShare, depth + 1);
    }
  }

  const balanceRow = await db.execute(
    sql`SELECT container_balance(${containerId}::uuid) AS b`,
  );
  void balanceRow;

  // Forward tracing follows everything that ever left, not the current balance.
  const everSent = addAll(
    (outbound.get(containerId) ?? []).map(
      (e) => parseDecimal(e.quantity) + parseDecimal(e.lossQuantity),
    ),
  );

  walk(containerId, everSent, 0);

  return { reached, destroyed, lost };
}

/**
 * Composition of what a container currently holds, apportioned from the refrigerant
 * declared on each contributing recovery. Superseded by laboratory analysis once a
 * sample from the container is accepted (REQ-55).
 */
export async function apportionedComposition(
  projectId: string,
  containerId: string,
  options: TraceOptions = {},
): Promise<{ code: string; quantity: string }[]> {
  const { contributions } = await traceBackward(projectId, containerId, options);

  const recoveryIds = contributions
    .map((c) => c.recoveryEventId)
    .filter((id): id is string => Boolean(id));

  if (recoveryIds.length === 0) return [];

  const result = await db.execute(sql`
    SELECT r.id, COALESCE(g.refrigerant_code, 'Unconfirmed') AS code
    FROM recovery_event r
    LEFT JOIN refrigerant g ON g.id = r.refrigerant_id
    WHERE r.id = ANY(${sql.raw(`ARRAY['${recoveryIds.join("','")}']::uuid[]`)})
  `);

  const codeOf = new Map(
    (result.rows as { id: string; code: string }[]).map((r) => [r.id, r.code]),
  );

  const totals = new Map<string, Decimal>();
  for (const c of contributions) {
    if (!c.recoveryEventId) continue;
    const code = codeOf.get(c.recoveryEventId) ?? "Unconfirmed";
    totals.set(code, (totals.get(code) ?? 0n) + c.quantity);
  }

  return [...totals.entries()]
    .map(([code, quantity]) => ({ code, quantity: formatDecimal(quantity) }))
    .sort((a, b) => Number(b.quantity) - Number(a.quantity));
}

export type ContributingRecovery = {
  id: string;
  reference: string;
  quantityRecovered: string;
  recoveredAt: Date;
  status: string;
  technician: string | null;
  site: string | null;
  refrigerant: string | null;
  /** How much of THIS container's contents is attributable to that recovery. */
  attributedQuantity: string;
};

/** The verifier's question: which recoveries contributed to this container? */
export async function contributingRecoveries(
  projectId: string,
  containerId: string,
  options: TraceOptions = {},
): Promise<ContributingRecovery[]> {
  const { contributions } = await traceBackward(projectId, containerId, options);
  const ids = contributions
    .map((c) => c.recoveryEventId)
    .filter((id): id is string => Boolean(id));

  if (ids.length === 0) return [];

  const result = await db.execute(sql`
    SELECT
      r.id,
      r.recovery_reference  AS "reference",
      r.quantity_recovered  AS "quantityRecovered",
      r.recovery_completed_at AS "recoveredAt",
      r.status,
      t.full_name           AS "technician",
      cp.name               AS "site",
      g.refrigerant_code    AS "refrigerant"
    FROM recovery_event r
    LEFT JOIN technician t ON t.id = r.technician_id
    LEFT JOIN collection_point cp ON cp.id = r.collection_point_id
    LEFT JOIN refrigerant g ON g.id = r.refrigerant_id
    WHERE r.id = ANY(${sql.raw(`ARRAY['${ids.join("','")}']::uuid[]`)})
    ORDER BY r.recovery_completed_at ASC
  `);

  const attributed = new Map(
    contributions
      .filter((c) => c.recoveryEventId)
      .map((c) => [c.recoveryEventId!, c.quantity]),
  );

  return (result.rows as unknown as Omit<ContributingRecovery, "attributedQuantity">[]).map(
    (row) => ({
      ...row,
      attributedQuantity: formatDecimal(attributed.get(row.id) ?? 0n),
    }),
  );
}
