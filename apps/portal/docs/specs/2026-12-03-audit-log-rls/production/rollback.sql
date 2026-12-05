-- Audit-log RLS: rollback on the production latte-lab Supabase project. Run only after a deliberate decision.
-- This reopens the exposure it fixed: anyone with the public key can again read, change and delete both audit tables.
-- Use it only if something that must use the browser roles turns out to depend on these tables. No row is changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE name = 'audit_log_rls') THEN
    RAISE EXCEPTION 'The audit_log_rls migration is not recorded. Stop and inspect; nothing was changed.';
  END IF;
END $guard$;
ALTER TABLE public.registration_audit_log DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_edit_log DISABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.registration_audit_log, public.event_edit_log TO anon, authenticated;
DELETE FROM supabase_migrations.schema_migrations WHERE name = 'audit_log_rls';
COMMIT;
