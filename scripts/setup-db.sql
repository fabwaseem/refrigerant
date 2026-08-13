-- ============================================================================
-- One-time database setup. Run as the postgres superuser:
--
--   psql -U postgres -f scripts/setup-db.sql
--
-- Change the password below BEFORE running, then use the same value in the
-- DATABASE_URL in your .env.local.
-- ============================================================================

\set app_password 'change_me_now'

-- Application role. Deliberately NOT a superuser: the append-only triggers are
-- only meaningful if the application cannot simply disable them.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cryolith') THEN
    CREATE ROLE cryolith LOGIN PASSWORD :'app_password';
  END IF;
END
$$;

SELECT 'CREATE DATABASE cryolith OWNER cryolith'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'cryolith')\gexec

\connect cryolith

-- gen_random_uuid() for uuid primary keys
CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- btree_gist for the non-overlapping reporting-period EXCLUDE constraint
CREATE EXTENSION IF NOT EXISTS btree_gist;

GRANT ALL ON SCHEMA public TO cryolith;
ALTER SCHEMA public OWNER TO cryolith;
