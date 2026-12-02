import { redirect } from "next/navigation";
import { auth } from "../auth";
import { membership } from "./membership";

export async function currentMember() {
  if (!process.env.COURSE_DATABASE_URL) return null;
  const session = await auth();
  return session?.user?.email ? membership(session.user.email) : null;
}

export async function requireInstructor() {
  const member = await currentMember();
  if (!member) redirect("/login");
  if (member.role !== "instructor") redirect("/workspace");
  return member;
}
