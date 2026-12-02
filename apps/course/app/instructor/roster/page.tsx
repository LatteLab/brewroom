import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireInstructor } from "../../../lib/access";
import { courseDatabase } from "../../../lib/database";
import { instructorEmail } from "../../../lib/membership";

const rosterPath = "/instructor/roster";
async function changeRoster(data: FormData) {
  "use server";
  await requireInstructor();
  const email = z
    .email()
    .max(254)
    .safeParse(String(data.get("email")).trim().toLowerCase());
  const team = data.get("team") ? Number(data.get("team")) : null;
  const action = data.get("action");
  if (
    !email.success ||
    instructorEmail(email.data) ||
    (team !== null && (!Number.isInteger(team) || team < 1 || team > 10))
  ) {
    redirect(rosterPath + "?result=invalid");
  }
  const db = courseDatabase();
  if (action === "add") {
    const rows =
      await db`INSERT INTO students (email, team) VALUES (${email.data}, ${team})
      ON CONFLICT DO NOTHING RETURNING email`;
    if (!rows.length) redirect(rosterPath + "?result=exists");
  } else if (action === "move") {
    await db`UPDATE students SET team = ${team} WHERE email = ${email.data}`;
  } else if (action === "remove") {
    await db`DELETE FROM students WHERE email = ${email.data}`;
  } else redirect(rosterPath + "?result=invalid");
  redirect(rosterPath + "?result=saved");
}

function TeamSelect({ team }: { team: number | null }) {
  return (
    <label>
      Team
      <select aria-label="Team" name="team" defaultValue={team ?? ""}>
        <option value="">Unassigned</option>
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i} value={i + 1}>
            Team {i + 1}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function Roster({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  await requireInstructor();
  const students = await courseDatabase()<
    { email: string; team: number | null }[]
  >`SELECT email, team FROM students ORDER BY team NULLS LAST, email`;
  const { result } = await searchParams;
  return (
    <section className="wrap desk">
      <Link href="/workspace">← Workspace</Link>
      <h1>Student roster</h1>
      <p>
        Add students with the email address they’ll use to sign in. You can
        assign their team now or later.
      </p>
      {result && (
        <p role="status">
          {result === "saved"
            ? "Roster updated."
            : result === "exists"
              ? "This student is already on the roster."
              : "Check the student email and team."}
        </p>
      )}
      <form className="desk-row" action={changeRoster}>
        <label>
          Student email
          <input name="email" type="email" required />
        </label>
        <TeamSelect team={null} />
        <button name="action" value="add">
          Add student
        </button>
      </form>
      <h2>Enrolled students ({students.length})</h2>
      {students.map((student) => (
        <form key={student.email} action={changeRoster} className="desk-row">
          <strong>{student.email}</strong>
          <input type="hidden" name="email" value={student.email} />
          <TeamSelect team={student.team} />
          <button name="action" value="move">
            Save team
          </button>
          <button className="secondary" name="action" value="remove">
            Remove access
          </button>
        </form>
      ))}
    </section>
  );
}
