import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attestation, destructionEvent, evidenceFile } from "@/db/schema";
import { contributingRecoveries, traceBackward } from "@/server/lineage";
import { parseDecimal } from "@/lib/decimal";

/**
 * The verifier's entry path — workflow W10.
 *
 * A reviewer starts at a destruction batch and asks one question: *where did this
 * material come from, and what evidence stands behind each step?* Everything here
 * answers that, walking the ledger backwards from the feed lines.
 *
 * The subtlety is that a fed container is **empty** by the time anyone verifies it. Its
 * current balance is zero, so the trace has to start from the quantity that actually
 * left, as of the moment it left — otherwise the batch appears to have come from
 * nowhere.
 */

export type CustodyRecovery = {
  reference: string;
  recoveredAt: string;
  technician: string | null;
  site: string | null;
  refrigerant: string | null;
  quantityRecovered: string;
  attributedQuantity: string;
  status: string;
  evidenceCount: number;
  hasAttestation: boolean;
};

export type CustodyContainer = {
  code: string;
  fedQuantity: number;
  recoveries: CustodyRecovery[];
  /** Material with no recovery event behind it — an adjustment or an unknown. */
  unattributed: number;
};

export type CustodyChain = {
  reference: string;
  batchReference: string | null;
  facility: string | null;
  destructionDate: string;
  status: string;
  feed: number;
  eligible: number;
  destroyed: number;
  certificateReference: string | null;
  containers: CustodyContainer[];
  totalRecoveries: number;
  /** Sum of what the trace could attribute, against the feed it should explain. */
  attributed: number;
  complete: boolean;
};

export async function custodyChain(
  projectId: string,
  reference: string,
): Promise<CustodyChain | null> {
  const [record] = await db
    .select()
    .from(destructionEvent)
    .where(
      and(
        eq(destructionEvent.projectId, projectId),
        eq(destructionEvent.destructionReference, reference),
      ),
    )
    .limit(1);

  if (!record) return null;

  const facilityRow = await db.execute(sql`
    SELECT facility_name AS "name" FROM destruction_facility WHERE id = ${record.destructionFacilityId}::uuid
  `);

  /* The feed lines are the ledger's own record of what this batch consumed. */
  const fed = await db.execute(sql`
    SELECT c.id AS "containerId", c.container_code AS "code", m.quantity AS "quantity"
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    JOIN container c ON c.id = m.source_container_id
    WHERE e.project_id = ${projectId}::uuid
      AND e.event_type = 'destruction_feed'
      AND e.status = 'posted' AND e.voided_at IS NULL
      AND e.source_reference = ${record.destructionReference}
    ORDER BY c.container_code
  `);

  const feedLines = fed.rows as unknown as {
    containerId: string;
    code: string;
    quantity: string;
  }[];

  const containers: CustodyContainer[] = [];
  let totalAttributed = 0;

  for (const line of feedLines) {
    const quantity = parseDecimal(line.quantity);

    const [recoveries, trace] = await Promise.all([
      contributingRecoveries(projectId, line.containerId, {
        quantity,
        asOf: record.destructionDate,
      }),
      traceBackward(projectId, line.containerId, {
        quantity,
        asOf: record.destructionDate,
      }),
    ]);

    const withEvidence = await attachEvidence(recoveries);

    const attributed = recoveries.reduce(
      (sum, r) => sum + Number(r.attributedQuantity),
      0,
    );

    /* Anything the walk reached with no recovery behind it. Surfaced rather than
       dropped: a verifier needs to see the gap, not a tidy total that hides it. */
    const unattributed = trace.contributions
      .filter((c) => !c.recoveryEventId)
      .reduce((sum, c) => sum + Number(c.quantity) / 1000, 0);

    totalAttributed += attributed;

    containers.push({
      code: line.code,
      fedQuantity: Number(line.quantity),
      recoveries: withEvidence,
      unattributed: Math.round(unattributed * 1000) / 1000,
    });
  }

  const feed = Number(record.feedQuantity);
  const attributed = Math.round(totalAttributed * 1000) / 1000;

  return {
    reference: record.destructionReference,
    batchReference: record.batchReference,
    facility: (facilityRow.rows[0] as { name: string } | undefined)?.name ?? null,
    destructionDate: record.destructionDate.toISOString(),
    status: record.status,
    feed,
    eligible: Number(record.eligibleQuantity),
    destroyed: Number(record.destroyedQuantity),
    certificateReference: record.certificateReference,
    containers,
    totalRecoveries: new Set(
      containers.flatMap((c) => c.recoveries.map((r) => r.reference)),
    ).size,
    attributed,
    /* Within a gram per hop of apportionment rounding. Anything larger means the
       chain does not fully explain the batch. */
    complete: Math.abs(feed - attributed) <= 0.02,
  };
}

async function attachEvidence(
  recoveries: Awaited<ReturnType<typeof contributingRecoveries>>,
): Promise<CustodyRecovery[]> {
  if (recoveries.length === 0) return [];

  const ids = recoveries.map((r) => r.id);

  const [counts, attestations] = await Promise.all([
    db
      .select({
        recoveryId: evidenceFile.entityId,
        files: sql<number>`count(*)::int`,
      })
      .from(evidenceFile)
      .where(
        and(
          eq(evidenceFile.entityType, "recovery_event"),
          eq(evidenceFile.status, "active"),
          inArray(evidenceFile.entityId, ids),
        ),
      )
      .groupBy(evidenceFile.entityId),
    /* Checked separately, not folded into the aggregate above: a recovery with no
       evidence rows contributes no group, and its attestation would vanish with it. */
    db
      .select({ recoveryId: attestation.recoveryEventId })
      .from(attestation)
      .where(inArray(attestation.recoveryEventId, ids)),
  ]);

  const byId = new Map(counts.map((row) => [row.recoveryId, Number(row.files)]));
  const attested = new Set(attestations.map((row) => row.recoveryId));

  return recoveries.map((recovery) => ({
    reference: recovery.reference,
    recoveredAt: new Date(recovery.recoveredAt).toISOString(),
    technician: recovery.technician,
    site: recovery.site,
    refrigerant: recovery.refrigerant,
    quantityRecovered: recovery.quantityRecovered,
    attributedQuantity: recovery.attributedQuantity,
    status: recovery.status,
    evidenceCount: byId.get(recovery.id) ?? 0,
    hasAttestation: attested.has(recovery.id),
  }));
}

/** Destruction batches a verifier can walk, newest first. */
export async function listCustodyChains(projectId: string) {
  const rows = await db
    .select({
      reference: destructionEvent.destructionReference,
      batchReference: destructionEvent.batchReference,
      destructionDate: destructionEvent.destructionDate,
      status: destructionEvent.status,
      feed: destructionEvent.feedQuantity,
      destroyed: destructionEvent.destroyedQuantity,
    })
    .from(destructionEvent)
    .where(eq(destructionEvent.projectId, projectId))
    .orderBy(sql`${destructionEvent.destructionDate} DESC`);

  return rows.map((row) => ({
    reference: row.reference,
    batchReference: row.batchReference,
    destructionDate: row.destructionDate.toISOString(),
    status: row.status,
    feed: Number(row.feed),
    destroyed: Number(row.destroyed),
  }));
}

/** Evidence attached to one recovery, for the verifier's drill-down. */
export async function evidenceForRecovery(projectId: string, reference: string) {
  return db
    .select()
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.projectId, projectId),
        eq(evidenceFile.entityType, "recovery_event"),
        eq(evidenceFile.status, "active"),
        sql`${evidenceFile.entityId} = (
          SELECT id FROM recovery_event
          WHERE project_id = ${projectId}::uuid AND recovery_reference = ${reference}
        )`,
      ),
    );
}
