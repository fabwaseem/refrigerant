-- ============================================================================
-- Human-readable reference sequencing
--
-- R-0281, M-0104, S-0018 … Operators quote these on paper, radios and weight
-- tickets, so they must be short, ordered and gap-free per project.
--
-- A plain Postgres SEQUENCE will not do: sequences are global, not per project,
-- and they deliberately leak numbers on rollback. A counter row taken under
-- FOR UPDATE serialises allocation and keeps the series dense.
--
-- Idempotent: safe to re-run.
-- ============================================================================

CREATE TABLE IF NOT EXISTS reference_sequence (
  project_id  uuid    NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  prefix      text    NOT NULL,
  next_value  integer NOT NULL DEFAULT 1,
  PRIMARY KEY (project_id, prefix)
);

CREATE OR REPLACE FUNCTION next_reference(
  p_project_id uuid,
  p_prefix     text,
  p_width      integer DEFAULT 4
)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  allocated integer;
BEGIN
  INSERT INTO reference_sequence (project_id, prefix, next_value)
  VALUES (p_project_id, p_prefix, 1)
  ON CONFLICT (project_id, prefix) DO NOTHING;

  -- FOR UPDATE: concurrent callers queue here rather than both reading the same
  -- number and producing a duplicate reference.
  UPDATE reference_sequence
     SET next_value = next_value + 1
   WHERE project_id = p_project_id
     AND prefix = p_prefix
  RETURNING next_value - 1 INTO allocated;

  RETURN p_prefix || '-' || lpad(allocated::text, p_width, '0');
END;
$$;
