# MIT 6.S190 · Engineering the Senses

Local design preview for IAP 2027. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm dev:course`. Open [the homepage](http://127.0.0.1:3002/6S190), [course projects](http://127.0.0.1:3002/6S190/projects), or [the sample project](http://127.0.0.1:3002/6S190/projects/color-of-a-cup). The course app serves its own Next.js assets under `/6S190`. Cafe forwards that path and its descendants to the independent Course deployment on Vercel. The public homepage is [lattelab.org/6S190](https://lattelab.org/6S190).

Run `pnpm --filter @lattelab/course lint`, `pnpm --filter @lattelab/course typecheck`, and `pnpm --filter @lattelab/course build` at the root. Without course service configuration, the public pages render their bundled content. With a course database, they read the latest published revision. The schedule in `schedule.ts` groups sessions by week and meeting date in the tentative syllabus order. Each session can include a speaker, slide and reading links, and an assignment title or link. Each date has a short description. Speakers, milestones and materials appear under the meeting when available. Confirm speaker assignments and the lecture sequence with staff before publication. The sample post describes a proposed experiment and includes no student results.

See the [course delivery plan](PLAN.md) for remaining requirements and editing permissions, and the [Vercel launch runbook](DEPLOYMENT.md) for public routing and release checks.

Course navigation loads pages on click because the Cafe proxy does not serve Next.js segment prefetches. In production the shared layout loads Speed Insights through `/6S190/speed-insights/`, which forwards the script and vitals to the Course project. View production Web Vitals in the [Course Speed Insights dashboard](https://vercel.com/dattran05s-projects/lattelab-course/speed-insights).

## Review login and instructor editing locally

1. From the repository root, run `docker compose -f apps/course/compose.yaml up -d --wait`. This starts a course-only Postgres volume and a local email inbox bound to loopback.
2. For a fresh checkout, copy `apps/course/.env.example` to `apps/course/.env.local`. Set `AUTH_SECRET` to the output of `openssl rand -hex 32`. Keep any existing local file. The host and port in `AUTH_URL` must match the browser address.
3. Initialize the local schema with `docker compose -f apps/course/compose.yaml exec -T db psql -v ON_ERROR_STOP=1 -U course -d course < apps/course/db/001-course.sql`. This can be repeated with the existing schema and data. Start the app with `pnpm dev:course` (port 3002), or `pnpm --filter @lattelab/course exec next dev --hostname 127.0.0.1 --port 3012` with a matching `AUTH_URL`.
4. Open `/6S190/login` and request a link for `instructor@example.test`. Open the [local inbox](http://127.0.0.1:58025), select the newest message, and open its link within 15 minutes. Select **Continue to workspace** to redeem it. Local delivery is available in loopback development with `COURSE_LOCAL_INBOX=1`.
5. In **Manage student roster**, add a test email and choose a team (1–10) or leave it unassigned. Open a second browser profile and sign in as that student. Check the team status, change the team, and remove access. Each private request rechecks membership.
6. In **Edit course content**, expand a week, meeting, and session to change speakers or attach slides, readings, or assignments. Edit the public course copy, instructor names and public contacts, office hours, syllabus PDF link, project brief, and dated announcements in their sections. **Save draft** persists edits for instructors. **Preview changes** shows the pending text and schedule. **Publish changes** updates the public site. An outdated editor must reload before it can overwrite a newer revision.

The comma-separated `COURSE_INSTRUCTOR_EMAILS` setting grants the initial instructors access. In **Manage instructor access**, an instructor can add or remove additional instructor emails without a deployment. Removing instructor access preserves any separate student enrollment. Apply `db/001-course.sql` to existing course databases before running this version. Staff can add and remove students and assign teams through the roster. The course uses Portal’s Auth.js Google and email sign-in pattern with course-owned identities, roster, sessions and session secret. For hosted verification, set the Course database URL, secret and public auth URL, configure a verified Resend sender and/or Google client, and register the Google callback at `/6S190/api/auth/callback/google`. Review the public-domain callback and instructor publishing flow in staging before release. Signed-in students can see their team assignment and read the published working brief on Projects. Signed-out visitors see the original introduction and sample. Project authoring and media uploads are later milestones.

## Supabase project connection

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/course/.env.local` to use the browser and server clients in `lib/supabase`. The registry also supplies a Supabase Auth session helper. Course routes use Auth.js for Google and email sign-in, so the helper is outside the request path.

The roster, instructor edits, and Auth.js adapter read `COURSE_DATABASE_URL`. The example environment uses Docker Postgres for isolated reviews. The local review on port 3012 was connected to the course Supabase project on December 2, 2026. Instructor and student email sign-in, team assignment, and access removal were verified there. A Vercel deployment needs its own environment configuration.

To connect a deployment, open the course project's **Connect** dialog, choose the transaction pooler, and save the connection string with its database password as the server-only `COURSE_DATABASE_URL` on that deployment. For a fresh course database, apply `db/001-course.sql` as the table owner. The script enables row-level security and removes browser API roles’ table privileges in the same transaction that creates the tables. Auth.js uses its Drizzle adapter, and the roster and editor use parameterized SQL through Postgres.js on the same server-side connection. [Supabase Postgres connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Data API access controls](https://supabase.com/docs/guides/api/securing-your-api)

## Test email sign-in with a real inbox

Set `COURSE_LOCAL_INBOX=0`, `AUTH_RESEND_KEY` and `EMAIL_FROM` in the Course app’s private environment. Use a sender on a domain verified in the Resend account for that key. Resend’s default `onboarding@resend.dev` sender supports tests to the account owner’s email only. [Resend sender verification](https://resend.com/domains)

Request the link from the local course login using an allowlisted instructor address or enrolled student address. Open the message on the computer running the course preview because the callback points to its local server. Both local and delivered emails use the subject **Your MIT 6.S190 sign-in link**, a branded HTML version, and a plain-text alternative. Opening the email link shows a confirmation page. Selecting **Continue to workspace** redeems the single-use token and creates the course session. Automated previews can load the confirmation page without signing in.

## Google sign-in with the shared Latte Lab client

Course and Portal can use the same Google Web application client and consent screen. Supply its client ID and secret to Course through its private environment. Configure the course's own `AUTH_SECRET`, database and instructor allowlist independently. In Google Auth Platform → **Clients**, add the exact course callback under **Authorized redirect URIs** alongside the Portal entries. [Google OAuth client settings](https://console.cloud.google.com/auth/clients)

| Environment | Course callback |
| --- | --- |
| Local review on port 3012 | `http://127.0.0.1:3012/6S190/api/auth/callback/google` |
| Production on the main domain | `https://lattelab.org/6S190/api/auth/callback/google` |

Use the host and port from the course's `AUTH_URL` for other development or staging addresses. If the client uses an external consent screen in Testing, add the Google accounts under **Audience → Test users**. Select **Continue with Google** to open the Google account chooser. After a denied attempt, select **Choose another Google account** to retry in the same browser. The verified Google email must match either an address in `COURSE_INSTRUCTOR_EMAILS` or a student roster entry. Staff profile edits do not grant access. Test the live course callback through the public domain before rolling out login. [Google OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect)

## Content and imagery

- Course headings use self-hosted Bricolage Grotesque Semibold. The Latte Lab wordmark uses Fraunces.

- Course and project links share Cafe’s [social preview image](https://lattelab.org/opengraph-image.png). Cafe owns the artwork. Course tabs display **MIT 6.S190 | Latte Lab**.
- [Course folder](https://drive.google.com/drive/folders/16ZVpdi3ffkyxNvOyHNgKpRlcqZj51_oy) and [web specification](https://docs.google.com/document/d/14lzjS8C_G2x5u1hikBM74DZPRv57o_4VfWVJ78LJTRs/edit) provide the course description, layout guidance, and example project topic.
- [Syllabus](https://drive.google.com/file/d/1AZZvHn0Gcn26flrACwNkwyMwNJoMXAkv/view) is bundled under `public/syllabus.pdf`. Replace it when the teaching team issues an update.
- The [instructor photos](https://drive.google.com/drive/folders/15cy2YGOoZWNlWhIXz5KimjzwjJN83WJZ) and [PEL logo](https://drive.google.com/file/d/17oYFjvGCYfvJRKXKg1R2yt0BHppjV7_D/view) are served as local WebP assets.
- The header and footer logos link to the main Latte Lab website. The adjacent **6.S190** header link opens the course homepage. The logo and three November 2026 Taste the Rainbow photos come from Cafe's [brand assets](../cafe/public/brand) and [event gallery](../cafe/public/photos/events). These photos document the club event. Each course page identifies their context. The sample's experimental method is illustrative.
