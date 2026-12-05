-- READ ONLY: pre-apply check for the audit-log RLS migration. Changes nothing.
select json_build_object(
  'audit_tables', (select json_agg(json_build_object('t', c.relname, 'owner', pg_get_userbyid(c.relowner), 'rls', c.relrowsecurity,
       'force', c.relforcerowsecurity, 'acl', c.relacl::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('registration_audit_log', 'event_edit_log')),
  'pos_events_owner', (select pg_get_userbyid(relowner) from pg_class where oid = 'public.pos_events'::regclass),
  'owner_bypasses_rls', (select rolbypassrls from pg_roles where oid = (select relowner from pg_class where oid = 'public.registration_audit_log'::regclass)),
  'audit_policies', (select count(*) from pg_policies where schemaname = 'public' and tablename in ('registration_audit_log', 'event_edit_log')),
  'recent_migrations', (select json_agg(version || ' ' || name order by version) from (select version, name from supabase_migrations.schema_migrations order by version desc limit 3) m),
  'waiting_locks', (select count(*) from pg_locks where not granted),
  'baseline', (select json_agg(json_build_object('t', c.relname,
       'n', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text,
       'h', (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(t::text, %L order by t::text), %L)) as h from public.%I t', '|', '', c.relname), false, true, '')))[1]::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r')
) as precheck;
