-- ============================================================================
-- Balance derivation and reporting-period integrity
--
-- Implements LINEAGE_AND_MASS_BALANCE_SPEC §2 and §5.5.
-- Idempotent: safe to re-run.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Reporting periods within one project may not overlap (REQ-03).
-- ---------------------------------------------------------------------------
ALTER TABLE reporting_period DROP CONSTRAINT IF EXISTS reporting_period_no_overlap;
ALTER TABLE reporting_period ADD CONSTRAINT reporting_period_no_overlap
  EXCLUDE USING gist (
    project_id WITH =,
    daterange(period_start, period_end, '[]') WITH &&
  );

-- ---------------------------------------------------------------------------
-- Container balance.
--
-- THE authoritative quantity for a container. Never stored, always derived
-- (plan §7.1). A loss is charged to the source: mass that left and never arrived.
--
-- All arithmetic stays in numeric — summing these in JavaScript would introduce
-- binary floating-point drift into a ledger.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION container_balance(
  p_container_id uuid,
  p_as_of timestamptz DEFAULT NULL
)
RETURNS numeric
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM(
      CASE WHEN m.destination_container_id = p_container_id THEN m.quantity      ELSE 0 END
    - CASE WHEN m.source_container_id      = p_container_id THEN m.quantity      ELSE 0 END
    - CASE WHEN m.source_container_id      = p_container_id THEN m.loss_quantity ELSE 0 END
  ), 0)::numeric(14,3)
  FROM material_movement m
  JOIN material_event e ON e.id = m.event_id
  WHERE e.status = 'posted'
    AND e.voided_at IS NULL
    AND (p_as_of IS NULL OR e.occurred_at <= p_as_of)
    AND (m.source_container_id = p_container_id
      OR m.destination_container_id = p_container_id);
$$;

-- ---------------------------------------------------------------------------
-- Project conservation check.
--
-- Returns the mass that the ledger cannot account for. MUST be zero: physical
-- discrepancies are recorded as losses and therefore appear on the right-hand
-- side. Any non-zero result is a software defect, not an operational one
-- (LINEAGE_AND_MASS_BALANCE_SPEC §4.1).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION project_unaccounted_mass(p_project_id uuid)
RETURNS numeric
LANGUAGE sql STABLE AS $$
  WITH posted AS (
    SELECT m.*
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    WHERE e.project_id = p_project_id
      AND e.status = 'posted'
      AND e.voided_at IS NULL
  ),
  totals AS (
    SELECT
      -- entered the system: lines with no source container
      COALESCE(SUM(CASE WHEN source_container_id IS NULL THEN quantity ELSE 0 END), 0) AS recovered,
      -- left the system: lines with no destination container
      COALESCE(SUM(CASE WHEN destination_container_id IS NULL THEN quantity ELSE 0 END), 0) AS discharged,
      COALESCE(SUM(loss_quantity), 0) AS losses
    FROM posted
  ),
  held AS (
    SELECT COALESCE(SUM(container_balance(c.id)), 0) AS balance
    FROM container c
    WHERE c.project_id = p_project_id
  )
  SELECT (t.recovered - t.discharged - t.losses - h.balance)::numeric(14,3)
  FROM totals t CROSS JOIN held h;
$$;

-- ---------------------------------------------------------------------------
-- Backward lineage: every container that contributed to the given one.
-- Recursive CTE rather than N+1 application queries (spec §5.5).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION container_lineage_upstream(
  p_container_id uuid,
  p_max_depth integer DEFAULT 32
)
RETURNS TABLE (
  source_container_id uuid,
  destination_container_id uuid,
  quantity numeric,
  occurred_at timestamptz,
  depth integer
)
LANGUAGE sql STABLE AS $$
  WITH RECURSIVE lineage AS (
    SELECT m.source_container_id, m.destination_container_id, m.quantity,
           e.occurred_at, 1 AS depth
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    WHERE m.destination_container_id = p_container_id
      AND e.status = 'posted' AND e.voided_at IS NULL

    UNION ALL

    SELECT m.source_container_id, m.destination_container_id, m.quantity,
           e.occurred_at, l.depth + 1
    FROM material_movement m
    JOIN material_event e ON e.id = m.event_id
    JOIN lineage l ON m.destination_container_id = l.source_container_id
    WHERE e.status = 'posted' AND e.voided_at IS NULL
      AND l.depth < p_max_depth
      AND l.source_container_id IS NOT NULL
  )
  SELECT * FROM lineage;
$$;
