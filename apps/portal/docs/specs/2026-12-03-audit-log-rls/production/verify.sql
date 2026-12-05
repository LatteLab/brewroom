-- READ ONLY: run after apply.sql. Confirms both audit tables are closed to browser roles and lists every table's
-- row count and checksum, to compare with the "baseline" from precheck.sql taken just before applying.
select json_build_object(
  'audit_tables', (select json_agg(json_build_object('t', c.relname, 'owner', pg_get_userbyid(c.relowner), 'rls', c.relrowsecurity,
       'force', c.relforcerowsecurity, 'acl', c.relacl::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('registration_audit_log', 'event_edit_log')),
  'audit_policies', (select count(*) from pg_policies where schemaname = 'public' and tablename in ('registration_audit_log', 'event_edit_log')),
  'browser_role_grants', (select count(*) from information_schema.role_table_grants where table_schema = 'public'
       and table_name in ('registration_audit_log', 'event_edit_log') and grantee in ('anon', 'authenticated', 'PUBLIC')),
  'service_role_grants', (select count(*) from information_schema.role_table_grants where table_schema = 'public'
       and table_name in ('registration_audit_log', 'event_edit_log') and grantee = 'service_role'),
  'history', (select json_agg(version || ' ' || name order by version) from supabase_migrations.schema_migrations where name in ('inventory', 'audit_log_rls')),
  'baseline', (select json_agg(json_build_object('t', c.relname,
       'n', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text,
       'h', (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(t::text, %L order by t::text), %L)) as h from public.%I t', '|', '', c.relname), false, true, '')))[1]::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r')
) as verify;
