import { courseDatabase } from "./database";

export function instructorEmail(email: string) {
  return (process.env.COURSE_INSTRUCTOR_EMAILS ?? "")
    .split(",")
    .some(
      (value) =>
        value.trim() &&
        value.trim().toLowerCase() === email.trim().toLowerCase(),
    );
}

export async function membership(address: string) {
  const email = address.trim().toLowerCase();
  if (instructorEmail(email)) return { role: "instructor", email } as const;
  const [student] = await courseDatabase()<{ team: number | null }[]>`
    SELECT team FROM students WHERE email = ${email}`;
  return student
    ? ({ role: "student", email, team: student.team } as const)
    : null;
}
