# MIT 6.S190 · Engineering the Senses

Local design preview for IAP 2027. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm dev:course`. Open [the homepage](http://127.0.0.1:3002/6S190), [course projects](http://127.0.0.1:3002/6S190/projects), or [the sample project](http://127.0.0.1:3002/6S190/projects/color-of-a-cup). The course app serves its own Next.js assets under `/6S190`. Cafe forwards that path and its descendants to the independent Course deployment on Vercel. The public homepage is [lattelab.org/6S190](https://lattelab.org/6S190).

Run `pnpm --filter @lattelab/course lint`, `pnpm --filter @lattelab/course typecheck`, and `pnpm --filter @lattelab/course build` at the root. The preview is static and needs no credentials. The schedule in `schedule.ts` groups sessions by week and meeting date in the tentative syllabus order. Each session can include a speaker, slide and reading links, and an assignment title or link. Each date has a short description. Speakers, milestones and materials appear under the meeting when available. Confirm speaker assignments and the lecture sequence with staff before publication. The sample post describes a proposed experiment and includes no student results.

See the [course delivery plan](PLAN.md) for remaining requirements and editing permissions, and the [Vercel launch runbook](DEPLOYMENT.md) for public routing and release checks.

Course navigation loads pages on click because the Cafe proxy does not serve Next.js segment prefetches. In production the shared layout loads Speed Insights through `/6S190/speed-insights/`, which forwards the script and vitals to the Course project. View production Web Vitals in the [Course Speed Insights dashboard](https://vercel.com/dattran05s-projects/lattelab-course/speed-insights).

## Content and imagery

- Course headings use self-hosted Bricolage Grotesque Semibold. The Latte Lab wordmark uses Fraunces.

- Course and project links share Cafe’s [social preview image](https://lattelab.org/opengraph-image.png). Cafe owns the artwork, and each course page supplies its own title.
- [Course folder](https://drive.google.com/drive/folders/16ZVpdi3ffkyxNvOyHNgKpRlcqZj51_oy) and [web specification](https://docs.google.com/document/d/14lzjS8C_G2x5u1hikBM74DZPRv57o_4VfWVJ78LJTRs/edit) provide the course description, layout guidance, and example project topic.
- [Syllabus](https://drive.google.com/file/d/1AZZvHn0Gcn26flrACwNkwyMwNJoMXAkv/view) is bundled under `public/syllabus.pdf`. Replace it when the teaching team issues an update.
- The [instructor photos](https://drive.google.com/drive/folders/15cy2YGOoZWNlWhIXz5KimjzwjJN83WJZ) and [PEL logo](https://drive.google.com/file/d/17oYFjvGCYfvJRKXKg1R2yt0BHppjV7_D/view) are served as local WebP assets.
- The header and footer use Cafe’s beaver-and-cup logo with its lowercase Fraunces lettering. The logo and three November 2026 Taste the Rainbow photos come from Cafe's [brand assets](../cafe/public/brand) and [event gallery](../cafe/public/photos/events). These photos document the club event. Each course page identifies their context. The sample's experimental method is illustrative.
