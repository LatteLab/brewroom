# Apply the inventory migration to production

These scripts put [20261105120000_inventory.sql](../../../../lib/db/migrations/20261105120000_inventory.sql) on the production `latte-lab` Supabase project. They follow [database-migrations.md](../../../database-migrations.md). They were applied on December 3, 2026; the [release record](../../../database-migrations.md#inventory-migration) has the version and verification.

The migration only adds five `inventory_` tables. It changes no existing table or row. It needs the three POS migrations, which production already has.

## Before you start

- **Get approval.** A team lead approves the apply, and the team has decided between this PR and PR #13. Both create an `inventory_items` table, so only one can be applied.
- **Pick a quiet time.** Choose a time with no live POS event. Live orders change POS rows between the before and after checks, which makes the comparison harder to read.
- **Use the right project.** Open the SQL editor for `latte-lab` (project `rlmgbbqyokizudzhfydp`). Never use `db:push` or `supabase db push` on production. Production has tables that aren't on `main`, and those commands would try to drop them.

## Steps

1. **Pre-check (read-only).** Run [precheck.sql](precheck.sql) and save the result. Stop unless all of these hold:
   - `inventory_like_tables` is `null`.
   - `recent_migrations` ends with `pos_removed_log_kerbs`.
   - `users_id_type` is `text`.
   - `menu_item_event_unique` lists a constraint.
   - `browser_roles` lists `anon`, `authenticated` and `service_role`.
   - `waiting_locks` is `0`.

   The `baseline` section records every existing table's row count and checksum.
2. **Apply.** Run [apply.sql](apply.sql) once, as a single run.
   - It is one transaction: it either fully succeeds or changes nothing.
   - It refuses if any inventory table or inventory history row already exists. It also refuses if the POS migrations are missing.
   - It gives up after 5 seconds if a lock is busy, rather than queueing behind live traffic.
   - It records the migration in `supabase_migrations.schema_migrations`, with its rollback statements, in the same way as the POS migrations.
3. **Verify (read-only).** Run [verify.sql](verify.sql). Expect:
   - five `inventory_tables`, each with `rls: true`;
   - `inventory_policies: 0` and `browser_role_grants: 0`;
   - `foreign_keys: 8`;
   - an `inventory` row in `history`.

   Its `baseline` must match the pre-check's for every table. Any table that differs must be explained by live activity in between, such as a sign-in.
4. **Record it.** Add the history version and the verification date to the release record in [database-migrations.md](../../../database-migrations.md).
5. **Deploy the code.** This is a separate approval. Merging PR #32 into `main` deploys the Inventory pages. Until then, the new tables sit unused.

## Undo

- **Code:** revert the merge, or use Vercel's instant rollback. POS and the kiosk keep working without inventory.
- **Database:** use [rollback.sql](rollback.sql) only after a deliberate decision. It never runs automatically.
  - It drops only the five inventory tables and their history row. It has no `CASCADE`, and it refuses if any other table references them.
  - It deletes inventory data entered since launch, so download `/admin/inventory/export` first.

## Rehearsal

On December 2, 2026, the scripts ran (and ran again after item names became unique regardless of case) against a local copy built to match production:
- Supabase's `anon`, `authenticated` and `service_role` roles, with their default table grants;
- the migration history table, with the three POS rows;
- the POS tables, a POS event and a drink;
- tables that exist only in production.

Results:

| Check | Result |
| --- | --- |
| Pre-check | All conditions above as expected |
| Apply | Five tables, RLS on, no browser-role grants, eight foreign keys, history row written |
| Existing tables after apply | Row counts and checksums identical to the pre-check |
| App against the new tables | Saved an item and read stock (2 × 3,785 + 500 = 8,070 ml) and the event's drinks |
| Item names | "WHOLE MILK" refused beside "Whole milk", by the database index and by the app |
| Second apply | Refused: "An inventory table already exists" |
| Apply with a POS table locked | Gave up after 5 seconds; no tables and no history row left behind |
| Rollback with inventory data present | Five tables and the history row removed; POS tables and users untouched; existing tables identical to the pre-check |
| Re-apply after rollback | Succeeded |
| Database without the POS history | Refused: "This is not the expected database" |

`apply.sql` contains the committed migration file verbatim, twice: once as the statements it runs, and once as the copy it records in the history.
