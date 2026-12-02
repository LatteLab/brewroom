import Link from "next/link";
import { requireInstructor } from "../../lib/access";
import { courseDraft } from "../../lib/content-store";
import { CourseEditor } from "./editor";

export default async function Instructor() {
  await requireInstructor();
  const draft = await courseDraft();
  return (
    <section className="wrap desk">
      <Link href="/workspace">← Workspace</Link>
      <h1>Edit course content</h1>
      <CourseEditor initial={draft.content} initialRevision={draft.revision} />
    </section>
  );
}
