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
