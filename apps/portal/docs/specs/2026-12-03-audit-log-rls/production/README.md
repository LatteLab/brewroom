# Apply the audit-log RLS migration to production

These scripts put [20261203220702_audit_log_rls.sql](../../../../lib/db/migrations/20261203220702_audit_log_rls.sql) on the production `latte-lab` Supabase project. They follow [database-migrations.md](../../../database-migrations.md). [design.md](../design.md) explains why the change is needed.

The migration turns on RLS for `registration_audit_log` and `event_edit_log` and removes the browser roles' grants. It changes no row. They were applied on December 3, 2026; the [release record](../../../database-migrations.md#audit-log-rls-migration) has the version and verification.

## Before you start

- **Get approval.** A team lead approves the apply.
- **Use the right project.** Open the SQL editor for `latte-lab` (project `rlmgbbqyokizudzhfydp`). Never use `db:push` or `supabase db push` on production.
- **Timing.** Any time works. The change takes a brief lock on the two tables. If registrations are being changed at that moment, the apply waits at most 5 seconds and then gives up, with nothing changed; run it again.

## Steps

1. **Pre-check (read-only).** Run [precheck.sql](precheck.sql) and save the result. Stop unless all of these hold:
   - `audit_tables` lists both tables with `rls: false` and `force: false`, owned by the same role as `pos_events_owner`;
   - `owner_bypasses_rls` is `true`;
   - `audit_policies` is `0`;
   - `recent_migrations` ends with `inventory`;
   - `waiting_locks` is `0`.

   The `baseline` section records every table's row count and checksum.
2. **Apply.** Run [apply.sql](apply.sql) once, as a single run.
   - It is one transaction: it either fully succeeds or changes nothing.
   - It refuses if the migration is already recorded or the inventory migration is missing. It also refuses if a table's owner differs from `pos_events`'s, if a table forces RLS, or if a table has policies.
   - Before committing, it checks that RLS is on and that `anon` and `authenticated` have no access left.
   - It records the migration in `supabase_migrations.schema_migrations`, with its rollback statements.
3. **Verify (read-only).** Run [verify.sql](verify.sql). Expect:
   - both tables with `rls: true`, `force: false`, and an `acl` listing only the owner and `service_role`;
   - `audit_policies: 0` and `browser_role_grants: 0`;
   - `service_role_grants` above 0;
   - an `audit_log_rls` row in `history`.

   Its `baseline` must match the pre-check's for every table. A difference must be explained by live activity in between, such as a sign-in or a registration.
4. **Check from outside.** Request either table with the public key. A count-only request is enough, for example:

   ```text
   HEAD https://rlmgbbqyokizudzhfydp.supabase.co/rest/v1/registration_audit_log?select=*
   apikey / Authorization: Bearer <the anon key from Portal's JavaScript>
   Prefer: count=exact
   ```

   Expect `401` (permission denied) for both tables. Before the change, these requests return 200 with counts of 63 and 5.
5. **Check Portal.** As an admin on app.lattelab.org, open an event's guest list, open a guest's history, and open the event's edit history. Both histories must still load. The next registration change must appear in the guest's history.
6. **Record it.** Add the history version and the verification date to [database-migrations.md](../../../database-migrations.md).
7. **Rerun the advisor.** Supabase's Security Advisor should no longer list "RLS Disabled in Public" for either table.

## Undo

Use [rollback.sql](rollback.sql) only after a deliberate decision. It reopens the exposure.
- It turns RLS off on both tables, grants `anon` and `authenticated` all privileges again (as before), and removes the history row.
- It changes no row.
- Use it only if something that relies on the browser roles turns out to depend on these tables. No current code does.

## Rehearsal

On December 3, 2026, the scripts ran on a local Postgres 14 database shaped like production:
- Supabase's `anon`, `authenticated` and `service_role` roles;
- the default grants that give browser roles every privilege on new tables;
- a non-superuser table owner with `BYPASSRLS`, standing in for production's `postgres`;
- the migration history with the POS and inventory rows;
- both audit tables with production's columns, foreign keys and row counts (63 and 5).

| Check | Result |
| --- | --- |
| Pre-check | All conditions above as expected |
| Before apply | `anon` could read the 63 audit rows and delete edit rows |
| Apply | RLS on for both tables; `acl` only the owner and `service_role`; history row written with one statement and one rollback |
| After apply, `anon` and `authenticated` | Select, insert and delete all refused: "permission denied" |
| After apply, the owner | Inserted into and read both tables (64 and 6 rows inside a rolled-back transaction) |
| After apply, `service_role` | Read 63 rows |
| Every table after apply | Row counts and checksums identical to the pre-check |
| Second apply | Refused: "An audit_log_rls migration is already recorded" |
| Apply with a table locked | Gave up after 5 seconds: "canceling statement due to lock timeout"; RLS still off, no history row |
| A table owned by another role | Refused: "An audit table has a different owner from pos_events, or forces RLS" |
| A table with a policy | Refused: "An audit table has policies" |
| Database without the inventory history | Refused: "This is not the expected database" |
| Rollback | RLS off, the original grants restored, history row removed; `anon` could read 63 rows again; checksums identical |
| Re-apply after rollback | Succeeded; `anon` refused again |

`test:pos:db` checks the committed migration. It fails without the file and passes with it.

`apply.sql` contains the committed migration file verbatim, twice: once as the statements it runs, and once as the copy it records in the history.
