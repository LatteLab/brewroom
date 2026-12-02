import { courseDatabase } from "./database";

export function configuredInstructors() {
  return (process.env.COURSE_INSTRUCTOR_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function instructorEmail(email: string) {
  return configuredInstructors().includes(email.trim().toLowerCase());
}

export async function membership(address: string) {
  const email = address.trim().toLowerCase();
  if (instructorEmail(email)) return { role: "instructor", email } as const;
  const [member] = await courseDatabase()<
    { instructor: boolean; team: number | null }[]
  >`SELECT true AS instructor, NULL::integer AS team FROM course_instructors WHERE email = ${email}
    UNION ALL
    SELECT false AS instructor, team FROM students WHERE email = ${email}
    ORDER BY instructor DESC LIMIT 1`;
  if (!member) return null;
  if (member.instructor) return { role: "instructor", email } as const;
  return { role: "student", email, team: member.team } as const;
}
