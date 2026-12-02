# 6.S190 course site delivery plan

Proposed on December 2, 2026 for IAP 2027. The first release can serve prospective students as soon as staff approve the public copy. The next milestone is an instructor adding January 5 slides without a developer. The last is a team publishing a lasting account of its experiment.

## Requirements audit

| Area | In the local preview | Remaining work |
| --- | --- | --- |
| Public course page | MIT EECS, course number and term, overview, meeting logistics, credits, accessible participation, four instructor portraits and contacts, faculty sponsor, grading, AI policy, syllabus PDF | Obtain the official IAP description and current PDF. Staff should approve the condensed policy wording and desktop masthead, which uses a photo beside the title where the spec sketches a centered header. Office hours can stay TBD. |
| Weekly schedule | Four weekly sections with eight dated meeting descriptions, tentative speakers, milestones, and support for per-session materials | Confirm the timetable and speaker credits. Collect public materials links or label links that require Canvas. Staff need controls to add, reorder, move, update, and remove sessions and resources. |
| Announcements | The logistics text tells students to check the site and Canvas | Add a dated, staff-editable announcements section with the newest item first. Staff can post the same message in Canvas manually. |
| Project brief and gallery | A public projects page and one clearly labeled illustrative post with club photos | Obtain the final brief, expectations, deadlines, and deliverables. Add the small sign-in link in the upper right. Generate gallery thumbnails, titles, team bylines, and individual posts from published work. Keep the example separate from the cohort archive. |
| Team workspace | Static pages | Authenticate students and staff, assign the roster to up to ten teams, provide one private draft per team, support editing and media, and implement review, publication, and unpublishing. |
| Deployment | Independent workspace with working local base path, assets and lowercase redirect | Create the third Vercel project, add course CI coverage, route the course prefix through Cafe, and test it through the actual public hostname. |

The schedule currently combines the PDF’s dates with the planning doc’s speaker names. The PDF puts brewing on the first Thursday and the tech case study on the second Thursday. The planning doc puts them on the first Tuesday and first Thursday respectively. Its week-three guests are tentative. Staff should approve one schedule before advertising specific talks. The shared folder has logos, instructor and guest portraits, and the PDF. The Docs table illustrates resource links but supplies no actual slides, readings, or assignment URLs. The flyer and example publicity emails are separate from the website deliverables. [Syllabus](https://drive.google.com/file/d/1AZZvHn0Gcn26flrACwNkwyMwNJoMXAkv/view) · [Staff planning notes](https://docs.google.com/document/d/1Zl6hzJwObPy2KX5N3uIARdF4ylIm9vgblf1ClZWmlQ8/edit) · [Web specification and wireframes](https://docs.google.com/document/d/14lzjS8C_G2x5u1hikBM74DZPRv57o_4VfWVJ78LJTRs/edit) · [Course folder](https://drive.google.com/drive/folders/16ZVpdi3ffkyxNvOyHNgKpRlcqZj51_oy)

## Who signs in and what they can change

| Person | Access | Editable fields and actions |
| --- | --- | --- |
| Visitor or listener | Public course page, schedule, announcements, syllabus, project brief and published archive | Read public content. |
| Enrolled student awaiting a team | Sign in and see assignment status | Staff record the student's team choice. This keeps enrollment support simple for a class of about 30. |
| Assigned student | Public pages plus their own team's workspace | Edit the team's title, summary, thumbnail, write-up, captions, alt text, supporting links, photos and video. Preview, save and submit for review. Students can see their public byline before submission. |
| Instructor | Course editor, team roster, all drafts and published projects | Edit course overview, logistics, instructor profiles and office hours, policy copy, syllabus, announcements, project instructions and the entire schedule. Assign or move students, return drafts with feedback, publish approved revisions and withdraw a post. |
| Technical maintainer | Course configuration and recovery | Set the initial instructor list, manage access and service configuration, and maintain the app. Brand, layout, course URL and production settings stay in Git or Vercel. |

**Recommended sign-in.** Start with emailed sign-in links sent to staff-approved addresses. This supports an MIT address or an invited collaborator without assuming that every MIT mailbox is a Google identity. Reuse Portal’s Auth.js, email-provider and Drizzle patterns with course-specific sessions, credentials and memberships. Deliver the links from a verified sender. Staff supply the initial instructor list and enrolled roster. A student signs in with their listed address and gets editing access after staff assign their team. If the teaching team requires institutional SSO, confirm the identity provider and callback registration before implementing that alternative.

**Recommended visibility.** Keep the project brief, example and finalized gallery public. Sign-in opens the private working area described in the spec. Students choose teammates and instructors record the assignments. Only the current team and course instructors may read draft text, preview images, or access draft uploads. Check membership on each server-side read and write. Apply roster changes immediately to the next request.

**Recommended publishing.** A team saves a draft, previews it, then submits a revision. An instructor publishes it or returns feedback. The public page shows the approved revision at a stable slug even while the team edits a later draft. Use the roster for the byline, with staff corrections to display names. Track the revision, last editor, and save time so two teammates cannot silently overwrite each other's work. After the showcase, freeze the semester archive and retain staff correction and withdrawal access.

## Data, editor and media

- **Course data.** Use course-owned Postgres tables for course content, ordered meetings and sessions, resource links, announcements, roster roles, team memberships, posts, revisions and media. Seed the first offering from the existing app and PDF. Keep the database connection, auth adapter data and media access separate from Portal. Save staff edits transactionally and refresh the affected public page after save. Use one stable syllabus link while replacing its file.
- **Student editor.** Start with the formatting students need for a blog post: headings, paragraphs, lists, links, images and video with a live preview. The spec explicitly mentions HTML/CSS. Ask if writing custom markup is a learning goal. If required, scope a restricted HTML/CSS authoring mode with isolated rendering before promising it, since the page shares an origin with Cafe. Keep scripts and arbitrary embeds outside the course document.
- **Media.** Support actual photo and video uploads. Use private object storage for originals and drafts, with short-lived upload authorization bound to the current team. Send larger files directly from the browser to storage. Start by proposing 10 MB per image, one 100 MB MP4 per team, and approved hosted-video links as an additional option. At ten teams, one full-size video each is about 1 GB of originals before images, revisions, or playback traffic. Staff should decide the real limits and retention from expected footage. Publish approved media with its revision and remove withdrawn media from public delivery. [Direct upload pattern](https://vercel.com/docs/vercel-blob/client-upload)
- **Public and private responses.** Cache published course content and project revisions. Keep editable pages, drafts, sessions and private media responses out of shared caches. Use a dedicated cookie name scoped to the course and verified canonical host. Confirm that auth links return to the right course page on the public hostname.

## Delivery order and review points

| Target | Owner and work | Ready when |
| --- | --- | --- |
| Publicity release | Teaching staff approve public copy, syllabus and schedule. Tech adds course CI and prepares the Vercel route. | A signed-out visitor on a phone opens the advertised URL, finds the room, downloads the PDF and reaches the projects page. Tentative items are marked. |
| Before the first class | Tech implements course-scoped login, roster import, data seeding, staff content editor and announcements. Staff test with a real instructor address. | An instructor moves a lecture, posts slides, replaces the syllabus and publishes an announcement. A signed-out browser sees each update without a rebuild. |
| Before teams begin drafting | Staff finalize the project brief and team choices. Tech implements membership, the editor, private uploads and revision handling. | Two teammates can safely save the same post. Another team cannot open its draft or media by direct URL. Moving a student changes their access. Test a failed upload and concurrent saves. |
| Before the showcase | Tech implements submission, review, bylines, public gallery, stable project URLs and media publication. Staff rehearse on a test team in staging. | The submitted revision is the one published. New edits stay private until approved. Unpublishing removes the public post and media. A visitor can play the approved video on a phone. |
| After IAP | Staff close edits and identify the archive owner. Tech verifies backup/export and access after the class ends. | Published links still resolve and staff can correct attribution or withdraw a project. |

## Decisions to bring to the teaching team

1. Which timetable and speaker names should go public? Who owns the final IAP copy, syllabus, Canvas links, assignment dates and project brief?
2. Can students and guest instructors use email sign-in links? Who supplies the roster, assigns teams, and handles late adds?
3. Is a formatted editor sufficient, or should students author HTML/CSS? How large and long are the videos likely to be?
4. Who approves publication? Confirm public bylines, permission for student media, and who can request corrections after IAP.

The first decision and design approval unlock the static launch. The remaining answers guide the instructor and student releases.
