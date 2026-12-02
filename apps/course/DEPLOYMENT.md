# Deploying 6.S190 under lattelab.org

Proposed runbook for the first approved release. The public address is `https://lattelab.org/6S190`. Cafe keeps the domain and forwards the course path to a separate Course project. Portal continues on `app.lattelab.org`. This design needs no new DNS record.

## What was verified on December 2, 2026

The connected Vercel team is `dattran05s-projects`. Its `cafe` project lists `lattelab.org` and `www.lattelab.org`. Its `brewroom` project lists `app.lattelab.org`. Both report Next.js and Node 24.x. The team inventory showed no dedicated Course project. The project summaries did not return build roots or install commands. The settings below come from the repo and are the proposed configuration for Course. [Existing deployment guide](../../docs/deployment.md)

The coursework lives on local branch `codex/course-first-pass`. Remote `main` lacked the app at review time. The course already sets the `/6S190` base path and redirects lowercase course URLs. Cafe currently has no course rewrite. The GitHub workspace checks cover Cafe and Portal.

## First release

1. **Prepare the code locally — tech team.** Add Course to the workspace CI matrix in `.github/workflows/checks.yml` and include an explicit Course build step. The current build steps are conditional on Cafe and Portal, so enlarging the matrix alone would only add lint and type checking. Run `pnpm install --frozen-lockfile`, then the `lint`, `typecheck` and `build` scripts with `pnpm --filter @lattelab/course`. Check both cases of the URL, the PDF, navigation and a project deep link on mobile.
2. **Make the app directory available to Vercel — repository maintainer.** After release approval, push the branch for review. One straightforward sequence is to merge the Course workspace and CI first, with Cafe’s public routing change in a second PR. The Vercel import wizard can then select a root that exists on `main`. This first merge can trigger the existing projects’ normal Git builds. The new public course path goes live with the Cafe routing release.
3. **Create the third project — Vercel team member.** In the same team as Cafe, open **Add New → Project**, import `LatteLab/brewroom` again, and choose an available project name such as `lattelab-course`. Keep the main domain assigned to Cafe. Set the following before the first Course build. [Vercel monorepos](https://vercel.com/docs/monorepos)

   | Course project setting | Value |
   | --- | --- |
   | Framework / Root Directory | Next.js / `apps/course` |
   | Production branch / Node.js | `main` / 24.x |
   | Install / Build / Output | `pnpm install --frozen-lockfile` / `pnpm build` / framework default |
   | Source outside the Root Directory | Enable to use the workspace root and shared lockfile |
   | Environment for the static app | `ENABLE_EXPERIMENTAL_COREPACK=1` in Preview and Production, matching the repo’s pnpm 10.24.0 setup |

   Check that the build log uses pnpm 10.24.0 and the Course build executes in its app directory. Once the deployment is Ready, copy the **stable production origin** from Course → Settings → Domains. Verify `/6S190` in a signed-out browser on that origin; `/` is outside the Course base path. Confirm the actual protection policy and active plan in the team dashboard. The static release needs no auth, mail, database or media credentials. [Build configuration](https://vercel.com/docs/builds/configure-a-build) · [Deployment Protection](https://vercel.com/docs/deployment-protection)
4. **Route the prefix in Cafe — tech team and Vercel team member.** In the Cafe project, define a server-side `COURSE_ORIGIN` containing the verified upstream origin only. Set it for the intended Preview and Production environments before their builds. Add a narrowly scoped external rewrite in `apps/cafe/next.config.ts`. For example, the Next.js source pattern `/:course(6[Ss]190)/:rest*` with destination `${COURSE_ORIGIN}/:course/:rest*` forwards the matched casing and the full remaining path. Course owns the lowercase redirect. Leave the rule out when the origin is unset in local Cafe development. Keep existing Cafe redirects. [Next.js multi-zones](https://nextjs.org/docs/app/guides/multi-zones) · [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

   The rewrite must cover the bare prefix, nested pages, `/6S190/_next/`, media, syllabus and future auth routes. Preserve query strings and the visitor-facing hostname. Keep the upstream on the stable project alias so a new Course release does not require a Cafe redeploy. Put the public canonical URL on project and course metadata, and use ordinary links across app boundaries.
5. **Review a Cafe preview before merging the route — tech team.** For the initial static rollout, the Cafe routing PR can target the approved, publicly readable Course production alias from step 3. This tests the real rewrite on a Cafe preview before touching the public domain. For later feature branches, explicitly pair the Course and Cafe previews when testing changes to both. A protected preview origin can return a Vercel sign-in page even when both builds succeeded. Use team-approved preview access for that pairing, and keep any bypass credential server-side. Never bake a bypass token into a client link or rewrite URL. [Vercel Git previews](https://vercel.com/docs/git) · [Preview protection options](https://vercel.com/docs/deployment-protection)
6. **Release and verify — repository maintainer.** Merge the tested Cafe routing PR. Verify each project’s expected Git SHA, Ready state and production assignment. Test the public paths below signed out before printing flyers or posting the course link. Record the working Course origin and both release SHAs in the deployment guide once the release actually happens.

| Check on the Cafe host | Expected result |
| --- | --- |
| `/6S190`, `/6S190#schedule` | Course page and weekly table render with the correct logo, styles and fonts. |
| `/6s190/projects/color-of-a-cup?from=flyer` | Redirects once to the uppercase path on the same host and retains the query. The old lowercase schedule bookmark retains its fragment. |
| `/6S190/projects`, a project deep link, and browser refresh | Projects load directly. Navigation stays under the public prefix. |
| PDF, portraits, post photos and a Course JS/CSS chunk | Responses have the correct content type and load signed out. |
| Unknown course URL, Cafe homepage and an existing Cafe redirect | Unknown course path returns a course 404. Cafe routes retain their existing behavior. |

**Rollback.** If only Course content or rendering breaks, restore the previous good Course production deployment. If forwarding breaks or the domain serves the wrong app, restore the last good Cafe routing configuration or deployment. For the first launch, reverting the routing PR removes the new entry point. Retest both applications and confirm subsequent Git releases will promote normally. [Vercel deployment rollback](https://vercel.com/docs/deployments/instant-rollback)

## When authentication and uploads land

- **Team setup.** Provision course-owned Postgres, a verified sign-in email sender, and private object storage. Connect isolated preview services and seed test instructors plus two student teams. Keep service credentials in the Course Vercel project. Apply reviewed schema changes explicitly, outside app builds. Record who owns billing, backups and the long-term archive.
- **Identity and editing.** Configure the browser-facing public auth base and endpoints beneath `https://lattelab.org/6S190`, with a stable equivalent for staging. Verify an actual email sign-in, sign-out, cookie scope, return URL, and instructor save through Cafe. For server actions across zones, validate the forwarded host and narrowly configure trusted origins if required. If staff select OAuth, register the exact production and staging callback paths with the identity provider. [Next.js multi-zone forms](https://nextjs.org/docs/app/guides/multi-zones)
- **Uploads and publication.** Check provider storage and delivery allowances against the agreed video size and number of teams. Upload one representative phone video directly to object storage, preview it privately, publish it, and play it signed out. Test a denied cross-team read and an unpublished media URL. Verify personalized responses stay private at the CDN. [Vercel client uploads](https://vercel.com/docs/vercel-blob/client-upload)
- **Release gates.** Test email delivery, a real callback, database writes, media access, and the approved revision appearing on the public gallery in staging. These checks require configured external services. The current local static preview cannot establish them. See the [delivery plan](PLAN.md) for roles and acceptance checks.
