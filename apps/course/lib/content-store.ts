import { connection } from "next/server";
import {
  courseSchema,
  initialCourse,
  type CourseContent,
} from "./course-content";
import { courseDatabase } from "./database";

export async function publishedCourse() {
  if (!process.env.COURSE_DATABASE_URL) return initialCourse;
  await connection();
  const [row] =
    await courseDatabase()`SELECT published::text AS published FROM course_content WHERE id = 1`;
  return row ? courseSchema.parse(JSON.parse(row.published)) : initialCourse;
}

export async function courseDraft() {
  const [row] =
    await courseDatabase()`SELECT draft::text AS draft, revision FROM course_content WHERE id = 1`;
  return row
    ? {
        content: courseSchema.parse(JSON.parse(row.draft)),
        revision: Number(row.revision),
      }
    : { content: initialCourse, revision: 0 };
}

export async function saveContent(
  content: CourseContent,
  revision: number,
  publish: boolean,
) {
  const db = courseDatabase();
  const draft = JSON.stringify(content);
  const rows =
    revision === 0
      ? await db`INSERT INTO course_content (id, revision, draft, published)
        VALUES (1, 1, ${draft}::jsonb, ${publish ? draft : JSON.stringify(initialCourse)}::jsonb)
        ON CONFLICT DO NOTHING RETURNING revision`
      : await db`UPDATE course_content SET draft = ${draft}::jsonb, revision = revision + 1,
        published = CASE WHEN ${publish} THEN ${draft}::jsonb ELSE published END
        WHERE id = 1 AND revision = ${revision} RETURNING revision`;
  return rows.length ? Number(rows[0].revision) : null;
}
