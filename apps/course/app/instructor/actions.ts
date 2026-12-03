"use server";

import { revalidatePath } from "next/cache";
import { requireInstructor } from "../../lib/access";
import { courseSchema } from "../../lib/course-content";
import { saveContent } from "../../lib/content-store";

export async function saveCourse(
  input: unknown,
  revision: number,
  mode: "draft" | "publish",
) {
  await requireInstructor();
  const result = courseSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    return { error: `Check ${issue.path.join(" → ")}. ${issue.message}` };
  }
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !["draft", "publish"].includes(mode)
  )
    return { error: "Invalid save request." };
  const next = await saveContent(result.data, revision, mode === "publish");
  if (!next)
    return {
      error:
        "Another instructor saved a change. Copy your edits and reload to use the latest version.",
    };
  if (mode === "publish") {
    revalidatePath("/");
    revalidatePath("/projects");
    revalidatePath("/materials/syllabus");
  }
  return { revision: next };
}
