import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../../auth";
import { currentMember } from "../../lib/access";
import { basePath } from "../../paths";

export default async function Workspace() {
  const member = await currentMember();
  if (!member) redirect("/login");
  return (
    <section className="wrap desk">
      <p className="kicker">MIT 6.S190</p>
      <h1>
        {member.role === "instructor"
          ? "Instructor workspace"
          : "Student workspace"}
      </h1>
      <p>Signed in as {member.email}</p>
      {member.role === "instructor" ? (
        <nav className="desk-links">
          <Link href="/instructor">Edit course content</Link>
          <Link href="/instructor/access">Manage instructor access</Link>
          <Link href="/instructor/roster">Manage student roster</Link>
        </nav>
      ) : (
        <p>
          {member.team
            ? `You are on Team ${member.team}.`
            : "Your instructor will assign your team here."}
        </p>
      )}
      <p><Link href="/projects">Read the project brief</Link></p>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: `${basePath}/login` });
        }}
      >
        <button>Sign out</button>
      </form>
    </section>
  );
}
