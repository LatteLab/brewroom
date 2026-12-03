-- READ ONLY: run after apply.sql. Confirms the inventory tables are locked down and lists every other table's
-- row count and checksum, to compare with the "baseline" from precheck.sql taken just before applying.
select json_build_object(
  'inventory_tables', (select json_agg(json_build_object('t', c.relname, 'rls', c.relrowsecurity) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'inventory\_%'),
  'inventory_policies', (select count(*) from pg_policies where schemaname = 'public' and tablename like 'inventory\_%'),
  'browser_role_grants', (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'inventory\_%' and grantee in ('anon','authenticated','PUBLIC')),
  'foreign_keys', (select count(*) from pg_constraint where contype = 'f' and conrelid::regclass::text like 'inventory\_%'),
  'history', (select json_agg(version || ' ' || name order by version) from supabase_migrations.schema_migrations where name in ('inventory','pos_removed_log_kerbs')),
  'baseline', (select json_agg(json_build_object('t', c.relname,
       'n', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text,
       'h', (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(t::text, %L order by t::text), %L)) as h from public.%I t', '|', '', c.relname), false, true, '')))[1]::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not like 'inventory\_%')
) as verify;
