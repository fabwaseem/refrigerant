import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";

/**
 * Mass balance — LINEAGE_AND_MASS_BALANCE_SPEC §4.
 *
 * Two different kinds of number live in this file and they must not be confused:
 *
 *  - **§4.1 conservation.** `recovered = held + destroyed + losses`. `unaccounted`
 *    must be *zero*, not small. A non-zero value is a software defect, because a real
 *    physical discrepancy is recorded as a loss and therefore already appears on the
 *    right-hand side.
 *  - **§4.3 discrepancies.** Two independent measurements of the same quantity. Here a
 *    non-zero result is expected and operationally meaningful.
 *
 * Presenting them in the same column would be the single most misleading thing this
 * product could do, so they are separate types with separate wording.
 */

export type MassBalanceStatement = {
  /** Entered the system: lines with no source container. */
  recovered: string;
  /** Currently in containers, summed from `container_balance()`. */
  held: string;
  /** Fed to destruction. */
  destroyed: string;
  /** Left without a destination for any other reason — leakage, samples, shortfalls. */
  otherOutflows: string;
  /** Charged to a source: mass that left and never arrived. */
  losses: string;
  /** MUST be zero. Anything else is a defect (§4.1). */
  unaccounted: string;
  /** True when the identity holds exactly. */
  reconciles: boolean;
};

/**
 * The conservation statement, optionally as of a past instant.
 *
 * Every figure comes from the movement ledger in one statement rather than from
 * several round trips that could observe different snapshots.
 */
export async function projectMassBalance(
  projectId: string,
  asOf?: Date,
): Promise<MassBalanceStatement> {
  const cutoff = asOf ? asOf.toISOString() : null;

  const result = await db.execute(sql`
    WITH posted AS (
      SELECT m.*, e.event_type
      FROM material_movement m
      JOIN material_event e ON e.id = m.event_id
      WHERE e.project_id = ${projectId}::uuid
        AND e.status = 'posted'
        AND e.voided_at IS NULL
        AND (${cutoff}::timestamptz IS NULL OR e.occurred_at <= ${cutoff}::timestamptz)
    )
    SELECT
      COALESCE(SUM(CASE WHEN source_container_id IS NULL THEN quantity ELSE 0 END), 0) AS "recovered",
      COALESCE(SUM(CASE WHEN destination_container_id IS NULL
                         AND event_type = 'destruction_feed' THEN quantity ELSE 0 END), 0) AS "destroyed",
      COALESCE(SUM(CASE WHEN destination_container_id IS NULL
                         AND event_type <> 'destruction_feed' THEN quantity ELSE 0 END), 0) AS "otherOutflows",
      COALESCE(SUM(loss_quantity), 0) AS "losses",
      (
        SELECT COALESCE(SUM(container_balance(c.id, ${cutoff}::timestamptz)), 0)
        FROM container c WHERE c.project_id = ${projectId}::uuid
      ) AS "held"
    FROM posted
  `);

  const row = result.rows[0] as Record<string, string>;

  const recovered = parseDecimal(row.recovered);
  const held = parseDecimal(row.held);
  const destroyed = parseDecimal(row.destroyed);
  const otherOutflows = parseDecimal(row.otherOutflows);
  const losses = parseDecimal(row.losses);

  const unaccounted = recovered - (held + destroyed + otherOutflows + losses);

  return {
    recovered: formatDecimal(recovered),
    held: formatDecimal(held),
    destroyed: formatDecimal(destroyed),
    otherOutflows: formatDecimal(otherOutflows),
    losses: formatDecimal(losses),
    unaccounted: formatDecimal(unaccounted),
    reconciles: unaccounted === 0n,
  };
}

export type PeriodMovement = {
  opening: string;
  recovered: string;
  destroyed: string;
  otherOutflows: string;
  losses: string;
  closing: string;
  /** Opening + inflows − outflows should equal closing, exactly. */
  reconciles: boolean;
};

/**
 * The §4.2 scoped statement for one reporting period.
 *
 * The opening balance is the closing balance of the instant before the period starts,
 * recomputed rather than stored — a stored opening figure is a second source of truth
 * that drifts the first time a back-dated correction lands.
 */
export async function periodMovement(
  projectId: string,
  periodStart: string,
  periodEnd: string,
): Promise<PeriodMovement> {
  /* `period_end` is a date; material posted during that day belongs to the period, so
     the cutoff is the end of it rather than midnight at its start. */
  const startInstant = new Date(`${periodStart}T00:00:00.000Z`);
  const endInstant = new Date(`${periodEnd}T23:59:59.999Z`);

  const before = await projectMassBalance(projectId, new Date(startInstant.getTime() - 1));
  const atEnd = await projectMassBalance(projectId, endInstant);

  const opening = parseDecimal(before.held);
  const closing = parseDecimal(atEnd.held);

  const recovered = parseDecimal(atEnd.recovered) - parseDecimal(before.recovered);
  const destroyed = parseDecimal(atEnd.destroyed) - parseDecimal(before.destroyed);
  const otherOutflows =
    parseDecimal(atEnd.otherOutflows) - parseDecimal(before.otherOutflows);
  const losses = parseDecimal(atEnd.losses) - parseDecimal(before.losses);

  const derived = opening + recovered - destroyed - otherOutflows - losses;

  return {
    opening: formatDecimal(opening),
    recovered: formatDecimal(recovered),
    destroyed: formatDecimal(destroyed),
    otherOutflows: formatDecimal(otherOutflows),
    losses: formatDecimal(losses),
    closing: formatDecimal(closing),
    reconciles: derived === closing,
  };
}

/* -------------------------------------------------------------------------- */
/* Discrepancy summary (§4.3)                                                 */
/* -------------------------------------------------------------------------- */

export type DiscrepancyRow = {
  check: string;
  reference: string;
  entityLabel: string;
  severity: string;
  variance: string;
  detectedAt: Date;
  status: string;
};

/**
 * The §4.3 checks, read from the exceptions they raised.
 *
 * Deliberately not recomputed here: the exception was raised at the moment two
 * measurements disagreed, with the tolerance that applied *then*. Re-deriving it now
 * against today's configuration would silently rewrite history whenever a tolerance
 * is edited.
 */
export async function discrepancySummary(projectId: string): Promise<DiscrepancyRow[]> {
  const result = await db.execute(sql`
    SELECT
      exception_type          AS "check",
      exception_reference     AS "reference",
      affected_entity_label   AS "entityLabel",
      severity                AS "severity",
      COALESCE(detail->>'Difference', '—') AS "variance",
      detected_at             AS "detectedAt",
      status                  AS "status"
    FROM exception
    WHERE project_id = ${projectId}::uuid
    ORDER BY
      CASE severity
        WHEN 'blocking' THEN 0 WHEN 'material' THEN 1
        WHEN 'warning' THEN 2 ELSE 3 END,
      detected_at DESC
  `);

  return (result.rows as unknown as DiscrepancyRow[]).map((row) => ({
    ...row,
    detectedAt: new Date(row.detectedAt),
  }));
}

/* -------------------------------------------------------------------------- */
/* Period readiness (REQ-78)                                                  */
/* -------------------------------------------------------------------------- */

export type ReadinessCheck = {
  label: string;
  detail: string;
  state: "pass" | "fail";
  /** A failing blocking check refuses the period lock. */
  blocking: boolean;
  href: string;
};

/**
 * The checks a period must pass before it may be locked.
 *
 * Every one of these is derived from the database, not asserted. A readiness screen
 * that says "pass" because nobody wired the query is worse than no screen at all.
 */
export async function readinessChecks(projectId: string): Promise<ReadinessCheck[]> {
  const result = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM recovery_event
        WHERE project_id = ${projectId}::uuid) AS "recoveries",
      (SELECT count(*)::int FROM recovery_event
        WHERE project_id = ${projectId}::uuid AND status = 'accepted') AS "accepted",
      (SELECT count(*)::int FROM exception
        WHERE project_id = ${projectId}::uuid AND status <> 'resolved'
          AND severity IN ('material', 'blocking')) AS "blockingExceptions",
      (SELECT count(*)::int FROM exception
        WHERE project_id = ${projectId}::uuid AND status <> 'resolved') AS "openExceptions",
      (SELECT count(*)::int FROM sample s
        WHERE s.project_id = ${projectId}::uuid AND s.status <> 'accepted') AS "pendingSamples",
      (SELECT count(*)::int FROM destruction_event
        WHERE project_id = ${projectId}::uuid
          AND status NOT IN ('approved', 'locked')) AS "unapprovedDestructions",
      (SELECT count(*)::int FROM destruction_event d
        JOIN destruction_facility f ON f.id = d.destruction_facility_id
        WHERE d.project_id = ${projectId}::uuid
          AND (f.permit_expiry IS NULL OR f.permit_expiry < d.destruction_date::date)) AS "invalidPermits",
      (SELECT count(*)::int FROM shipment
        WHERE project_id = ${projectId}::uuid AND status = 'in_transit') AS "inTransit",
      project_unaccounted_mass(${projectId}::uuid) AS "unaccounted"
  `);

  const row = result.rows[0] as Record<string, number | string>;
  const n = (key: string) => Number(row[key] ?? 0);

  const unaccounted = parseDecimal(String(row.unaccounted ?? "0"));

  return [
    {
      label: "Recovery completeness",
      detail:
        n("recoveries") === n("accepted")
          ? `All ${n("accepted")} recoveries accepted`
          : `${n("recoveries") - n("accepted")} of ${n("recoveries")} recoveries not yet accepted`,
      state: n("recoveries") === n("accepted") ? "pass" : "fail",
      /* Not blocking: an unaccepted recovery has contributed no mass to the ledger,
         so it cannot make the period's numbers wrong — only incomplete. */
      blocking: false,
      href: "/dashboard/recoveries",
    },
    {
      label: "Conservation identity",
      detail: reconciliationDetail(unaccounted),
      state: unaccounted === 0n ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/mass-balance",
    },
    {
      label: "Material discrepancies",
      detail:
        n("blockingExceptions") === 0
          ? n("openExceptions") === 0
            ? "No open exceptions"
            : `${n("openExceptions")} open, none of them period-blocking`
          : `${n("blockingExceptions")} unresolved material or blocking exceptions`,
      state: n("blockingExceptions") === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/exceptions",
    },
    {
      label: "Laboratory analysis",
      detail:
        n("pendingSamples") === 0
          ? "Every sample has an accepted analysis"
          : `${n("pendingSamples")} samples without an accepted analysis`,
      state: n("pendingSamples") === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/samples",
    },
    {
      label: "Destruction approval",
      detail:
        n("unapprovedDestructions") === 0
          ? "Every destruction event is approved"
          : `${n("unapprovedDestructions")} destruction events awaiting approval`,
      state: n("unapprovedDestructions") === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/destruction",
    },
    {
      label: "Facility permits",
      detail:
        n("invalidPermits") === 0
          ? "Every destruction happened under a valid permit"
          : `${n("invalidPermits")} destructions have no valid permit for their date`,
      state: n("invalidPermits") === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/destruction",
    },
    {
      label: "Material in transit",
      detail:
        n("inTransit") === 0
          ? "Nothing is currently on the road"
          : `${n("inTransit")} shipments still in transit`,
      /* Blocking: material whose destination weight is unknown cannot be reported on
         either side of the period boundary without guessing. */
      state: n("inTransit") === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/shipments",
    },
  ];
}

function reconciliationDetail(unaccounted: Decimal): string {
  if (unaccounted === 0n) return "Recovered mass equals held + destroyed + losses, exactly";
  return (
    `${formatDecimal(unaccounted)} kg cannot be accounted for. This is a system defect, ` +
    `not an operational discrepancy — physical losses are already recorded as losses.`
  );
}

export type Readiness = {
  checks: ReadinessCheck[];
  passed: number;
  total: number;
  percent: number;
  blockers: number;
};

export async function periodReadiness(projectId: string): Promise<Readiness> {
  const checks = await readinessChecks(projectId);
  const passed = checks.filter((c) => c.state === "pass").length;

  return {
    checks,
    passed,
    total: checks.length,
    percent: Math.round((passed / checks.length) * 100),
    blockers: checks.filter((c) => c.state === "fail" && c.blocking).length,
  };
}
