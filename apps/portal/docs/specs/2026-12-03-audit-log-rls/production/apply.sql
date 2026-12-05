-- Audit-log RLS: apply to the production latte-lab Supabase project, once, in the SQL editor.
-- Turns on RLS and removes browser-role grants on registration_audit_log and event_edit_log, then records the migration.
-- The body between the guard and the check is lib/db/migrations/20261203220702_audit_log_rls.sql, unedited.
-- One transaction: if any statement or check fails, or a lock is not granted within 5 seconds, nothing is changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF to_regclass('public.registration_audit_log') IS NULL OR to_regclass('public.event_edit_log') IS NULL THEN
    RAISE EXCEPTION 'An audit table is missing. This is not the expected database; nothing was changed.';
  END IF;
  IF NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE name = 'inventory') THEN
    RAISE EXCEPTION 'The inventory migration is not recorded. This is not the expected database; nothing was changed.';
  END IF;
  IF EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE name = 'audit_log_rls') THEN
    RAISE EXCEPTION 'An audit_log_rls migration is already recorded. Stop and inspect; nothing was changed.';
  END IF;
  -- Portal already reads the RLS-protected POS tables; the audit tables must have the same owner so Portal keeps its access.
  IF EXISTS (SELECT FROM pg_class WHERE oid IN ('public.registration_audit_log'::regclass, 'public.event_edit_log'::regclass)
             AND (relowner <> (SELECT relowner FROM pg_class WHERE oid = 'public.pos_events'::regclass) OR relforcerowsecurity)) THEN
    RAISE EXCEPTION 'An audit table has a different owner from pos_events, or forces RLS. Portal could lose access; nothing was changed.';
  END IF;
  IF EXISTS (SELECT FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('registration_audit_log', 'event_edit_log')) THEN
    RAISE EXCEPTION 'An audit table has policies. Stop and inspect; nothing was changed.';
  END IF;
END $guard$;

-- Close browser access to the two audit tables. They were created with RLS off, and Supabase's default grants gave
-- anon and authenticated every privilege, so anyone holding the public key could read, change or delete their rows.
-- Portal reads and writes them only through its server connection as postgres, which owns them and bypasses RLS.
-- Like the POS and inventory tables, they get no policies: they are server-only. No row is changed.

ALTER TABLE "registration_audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_edit_log" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM authenticated;
  END IF;
END $$;

DO $check$ BEGIN
  IF EXISTS (SELECT FROM pg_class WHERE oid IN ('public.registration_audit_log'::regclass, 'public.event_edit_log'::regclass) AND NOT relrowsecurity) THEN
    RAISE EXCEPTION 'RLS did not turn on; nothing was changed.';
  END IF;
  IF EXISTS (SELECT FROM pg_roles r CROSS JOIN (VALUES ('public.registration_audit_log'), ('public.event_edit_log')) t(name)
             WHERE r.rolname IN ('anon', 'authenticated') AND has_table_privilege(r.oid, t.name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) THEN
    RAISE EXCEPTION 'A browser role still has access; nothing was changed.';
  END IF;
END $check$;

INSERT INTO supabase_migrations.schema_migrations (version, name, statements, rollback, created_by)
VALUES (to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS'), 'audit_log_rls',
  ARRAY[$migration$-- Close browser access to the two audit tables. They were created with RLS off, and Supabase's default grants gave
-- anon and authenticated every privilege, so anyone holding the public key could read, change or delete their rows.
-- Portal reads and writes them only through its server connection as postgres, which owns them and bypasses RLS.
-- Like the POS and inventory tables, they get no policies: they are server-only. No row is changed.

ALTER TABLE "registration_audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_edit_log" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE registration_audit_log, event_edit_log FROM authenticated;
  END IF;
END $$;$migration$],
  ARRAY[$rollback$ALTER TABLE public.registration_audit_log DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_edit_log DISABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.registration_audit_log, public.event_edit_log TO anon, authenticated;$rollback$],
  'sql-editor');
COMMIT;
