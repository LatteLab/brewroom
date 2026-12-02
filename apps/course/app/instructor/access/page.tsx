import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireInstructor } from "../../../lib/access";
import { courseDatabase } from "../../../lib/database";
import { configuredInstructors, instructorEmail } from "../../../lib/membership";

const path = "/instructor/access";

async function updateInstructors(form: FormData) {
  "use server";
  const actor = await requireInstructor();
  const email = z.email().max(254).safeParse(String(form.get("email")).trim().toLowerCase());
  if (!email.success) redirect(path + "?result=invalid");
  if (instructorEmail(email.data)) redirect(path + "?result=configured");
  const db = courseDatabase();
  switch (form.get("action")) {
    case "add": {
      const rows = await db`INSERT INTO course_instructors (email) VALUES (${email.data})
        ON CONFLICT DO NOTHING RETURNING email`;
      redirect(path + (rows.length ? "?result=added" : "?result=exists"));
    }
    case "remove":
      if (actor.email === email.data) redirect(path + "?result=self");
      await db`DELETE FROM course_instructors WHERE email = ${email.data}`;
      redirect(path + "?result=removed");
    default:
      redirect(path + "?result=invalid");
  }
}

const messages = new Map([
  ["invalid", "Enter a valid instructor email."],
  ["configured", "This instructor has access through the course settings."],
  ["added", "Instructor access granted."],
  ["exists", "That email already has instructor access."],
  ["removed", "Instructor access removed."],
  ["self", "Ask another instructor to remove your instructor access."],
]);

export default async function InstructorAccess({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const actor = await requireInstructor();
  const managed = await courseDatabase()<{ email: string }[]>`SELECT email FROM course_instructors ORDER BY email`;
  const configured = [...new Set(configuredInstructors())].sort();
  const message = messages.get((await searchParams).result ?? "");
  return (
    <section className="wrap desk">
      <Link href="/workspace">← Workspace</Link>
      <h1>Instructor access</h1>
      <p>Instructors can publish course content, manage the student roster, and grant instructor access.</p>
      {message && <p role="status">{message}</p>}
      <form action={updateInstructors} className="desk-row">
        <label>Instructor email<input type="email" name="email" required /></label>
        <button name="action" value="add">Add instructor</button>
      </form>
      <h2>Course instructors</h2>
      {configured.map((email) => <p key={email}>{email} · Managed in course settings</p>)}
      {managed.filter(({ email }) => !configured.includes(email)).map(({ email }) => (
        <form action={updateInstructors} className="desk-row" key={email}>
          <strong>{email}</strong>
          <input type="hidden" name="email" value={email} />
          {email !== actor.email && <button className="secondary" name="action" value="remove">Remove instructor access</button>}
        </form>
      ))}
      <p>Removing instructor access preserves any existing student enrollment.</p>
    </section>
  );
}
