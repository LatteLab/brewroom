-- Inventory: rollback on the production latte-lab Supabase project. Run only after a deliberate decision.
-- Removes only the five inventory_ tables and their history row. POS, events, users and every other table are untouched.
-- No CASCADE: if anything outside inventory depends on these tables, the guard stops it and nothing is changed.
-- This deletes inventory data entered after launch. Download /admin/inventory/export first if it is worth keeping.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF EXISTS (SELECT FROM pg_constraint c WHERE c.contype = 'f'
             AND c.confrelid::regclass::text LIKE 'inventory\_%'
             AND c.conrelid::regclass::text NOT LIKE 'inventory\_%') THEN
    RAISE EXCEPTION 'A non-inventory table references an inventory table. Stop and inspect; nothing was changed.';
  END IF;
END $guard$;
DROP TABLE public.inventory_menu_links;
DROP TABLE public.inventory_item_packages;
DROP TABLE public.inventory_recipes;
DROP TABLE public.inventory_items;
DROP TABLE public.inventory_equipment;
DELETE FROM supabase_migrations.schema_migrations WHERE name = 'inventory';
COMMIT;
