# Brewroom workspace

Latte Lab's public website and member portal share this repository and deploy separately.

This repository is the source for both Vercel projects. The standalone `LatteLab/cafe` repository is historical; make public website changes here in `apps/cafe`. Pushes to `main` trigger production deployments through Vercel's Git integration. Follow `docs/deployment.md` to verify the matching commit and distinguish local build restrictions from deployment failures.

- `apps/cafe` is the public website at lattelab.org. Read `apps/cafe/CLAUDE.md` and `AGENTS.md` for design and content guidance.
- `apps/portal` is the member and admin app at app.lattelab.org. Read `apps/portal/CLAUDE.md` for auth, data, and workflow rules.
- `apps/course` is the local MIT 6.S190 course preview. Run `pnpm dev:course` and open `http://127.0.0.1:3002/6S190`. See `apps/course/README.md` for its sources and checks.

Use Node from `.nvmrc` and pnpm from `package.json#packageManager`. Install once at the root with `pnpm install --frozen-lockfile`. Commit only the root `pnpm-lock.yaml`. Keep each app's framework versions, configuration, and dependencies independent.

Run `pnpm dev:cafe` on port 3000 or `pnpm dev:portal` on port 3001. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` for verification. The root test command covers Cafe's gallery tests. Run `pnpm --filter @lattelab/portal test:pos` and `test:inventory` for Portal's POS and inventory domain tests; their `test:pos:db` and `test:inventory:db` commands require the disposable loopback database described in the Portal README.

Environment files belong inside the app that uses them. Never copy portal credentials into Cafe or the workspace root. Database commands must run through `pnpm --filter @lattelab/portal` so Drizzle resolves the portal's environment and schema. Installation and builds must not run migrations or send email.

Keep contribution instructions in `README.md`, deployment instructions in `docs/deployment.md`, and monorepo import provenance in `docs/monorepo-migration.md`. Portal database changes follow `apps/portal/docs/database-migrations.md`. Current feature behavior belongs in its design; dated implementation plans retain delivery history. Add shared packages only when existing code needs them. Turbo is not configured.
