-- READ ONLY: pre-apply check for the inventory migration. Changes nothing.
select json_build_object(
  'inventory_like_tables', (select json_agg(c.relname order by c.relname) from pg_class c where c.relnamespace = 'public'::regnamespace and (c.relname like 'inventory%' or c.relname like 'pos_menu_ingredient%')),
  'recent_migrations', (select json_agg(version || ' ' || name order by version) from (select version, name from supabase_migrations.schema_migrations order by version desc limit 4) m),
  'users_id_type', (select format_type(a.atttypid, a.atttypmod) from pg_attribute a where a.attrelid = 'public.users'::regclass and a.attname = 'id'),
  'menu_item_event_unique', (select json_agg(conname) from pg_constraint where conrelid = 'public.pos_event_menu_items'::regclass and contype in ('u','p')
      and (select array_agg(attname::text order by attname) from pg_attribute where attrelid = conrelid and attnum = any(conkey)) = array['event_id','id']),
  'browser_roles', (select json_agg(rolname order by rolname) from pg_roles where rolname in ('anon','authenticated','service_role')),
  'gen_random_uuid', (select count(*) from pg_proc where proname = 'gen_random_uuid'),
  'waiting_locks', (select count(*) from pg_locks where not granted),
  'baseline', (select json_agg(json_build_object('t', c.relname,
       'n', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text,
       'h', (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(t::text, %L order by t::text), %L)) as h from public.%I t', '|', '', c.relname), false, true, '')))[1]::text) order by c.relname)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not like 'inventory\_%')
) as precheck;
