import { publishedCourse } from "../../../lib/content-store";

export async function GET() {
  const { syllabus } = await publishedCourse();
  return new Response(null, {
    status: 307,
    headers: { Location: syllabus, "Cache-Control": "no-store" },
  });
}
