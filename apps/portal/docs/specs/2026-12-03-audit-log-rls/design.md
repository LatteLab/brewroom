# Close browser access to the audit logs

## Problem

On December 3, 2026, Supabase's Security Advisor reported two errors on the production `latte-lab` project: `registration_audit_log` and `event_edit_log` have row level security turned off.

Both tables were created with Supabase's default grants, which give the `anon` and `authenticated` roles every privilege. With RLS off, nothing narrows that. The `anon` key ships in Portal's JavaScript for Storage uploads, so anyone who copies it can use Supabase's REST and GraphQL APIs on these tables:

- read all 63 registration audit rows, which pair member IDs with their registration, lottery and no-show history;
- read the 5 event edit rows;
- insert, change or delete rows in either table, which would corrupt the audit trail.

The production catalog showed every privilege for `anon` and `authenticated`. A row-count request with the public key returned 63 and 5. No rows were read or changed while checking.

Every other Portal table already has RLS on. The POS and inventory tables also revoke the browser roles.

## Fix

[20261203220702_audit_log_rls.sql](../../../lib/db/migrations/20261203220702_audit_log_rls.sql) does three things:

- turns RLS on for both tables, with no policies;
- revokes all privileges from `PUBLIC`, `anon` and `authenticated`, as the POS and inventory migrations do;
- changes no row and no column.

`lib/db/schema.ts` marks both tables `.enableRLS()`, so the schema matches the database.

## Why Portal keeps working

Portal reads and writes these tables only on the server, through Drizzle in `lib/db/event-queries.ts`, using its database connection as `postgres`.

In production, `postgres` owns both tables and has `BYPASSRLS`. It also owns the POS tables, which already run with RLS on. No code uses the Supabase client on these tables, on any branch. `service_role` keeps its grants and also bypasses RLS.

The apply script refuses to run if either table's owner differs from `pos_events`'s owner. It also refuses if either table forces RLS or already has policies, because then Portal's access could change.

## Release

[The production runbook](production/README.md) has the guarded scripts and the rehearsal results.

The database change doesn't depend on a code deploy. The schema and test changes can merge before or after it.
