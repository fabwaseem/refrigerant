-- ============================================================================
-- Append-only guards
--
-- Plan §28: posted movements must not be updatable or deletable, and the audit
-- trail must be permanent. Application-level discipline is not evidence — an
-- auditor asks what the database prevents, so these are triggers.
--
-- Idempotent: safe to re-run.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- The audit trail is insert-only. No exceptions, including for administrators.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION refuse_mutation()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'Table % is append-only; % is not permitted. Record a compensating entry instead.',
    TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS audit_event_no_update ON audit_event;
CREATE TRIGGER audit_event_no_update
  BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION refuse_mutation();

-- ---------------------------------------------------------------------------
-- A posted material event is frozen. Only the void columns may change, and only
-- to transition a posted event to voided — never back, and never its quantities,
-- timing or type.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION guard_posted_material_event()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'posted' THEN
      RAISE EXCEPTION
        'Material event % is posted and cannot be deleted. Post a reversing event instead.',
        OLD.event_reference
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'posted' THEN
    IF NEW.event_type      IS DISTINCT FROM OLD.event_type
    OR NEW.occurred_at     IS DISTINCT FROM OLD.occurred_at
    OR NEW.project_id      IS DISTINCT FROM OLD.project_id
    OR NEW.event_reference IS DISTINCT FROM OLD.event_reference
    OR NEW.posted_at       IS DISTINCT FROM OLD.posted_at THEN
      RAISE EXCEPTION
        'Material event % is posted; its substance cannot be edited. Post a reversing event instead.',
        OLD.event_reference
        USING ERRCODE = 'restrict_violation';
    END IF;

    IF NEW.status NOT IN ('posted', 'voided') THEN
      RAISE EXCEPTION
        'Material event % cannot return to % once posted.', OLD.event_reference, NEW.status
        USING ERRCODE = 'restrict_violation';
    END IF;

    IF NEW.status = 'voided' AND (NEW.void_reason IS NULL OR btrim(NEW.void_reason) = '') THEN
      RAISE EXCEPTION 'Voiding material event % requires a reason.', OLD.event_reference
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS material_event_guard ON material_event;
CREATE TRIGGER material_event_guard
  BEFORE UPDATE OR DELETE ON material_event
  FOR EACH ROW EXECUTE FUNCTION guard_posted_material_event();

-- ---------------------------------------------------------------------------
-- Movement lines belonging to a posted event are immutable outright. Changing a
-- quantity here would silently rewrite history and every balance derived from it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION guard_posted_movement()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_status text;
  parent_ref    text;
BEGIN
  SELECT e.status, e.event_reference INTO parent_status, parent_ref
  FROM material_event e
  WHERE e.id = COALESCE(NEW.event_id, OLD.event_id);

  IF parent_status = 'posted' THEN
    RAISE EXCEPTION
      'Movement lines of posted event % are immutable (%).', parent_ref, TG_OP
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS material_movement_guard ON material_movement;
CREATE TRIGGER material_movement_guard
  BEFORE UPDATE OR DELETE ON material_movement
  FOR EACH ROW EXECUTE FUNCTION guard_posted_movement();

-- ---------------------------------------------------------------------------
-- A locked destruction event cannot be edited directly (REQ-67).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION guard_locked_destruction()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'locked' AND NEW.status = 'locked' THEN
    RAISE EXCEPTION
      'Destruction event % is locked and cannot be edited.', OLD.destruction_reference
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS destruction_event_guard ON destruction_event;
CREATE TRIGGER destruction_event_guard
  BEFORE UPDATE ON destruction_event
  FOR EACH ROW EXECUTE FUNCTION guard_locked_destruction();
