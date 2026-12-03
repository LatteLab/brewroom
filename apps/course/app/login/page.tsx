import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { emailEnabled, googleEnabled, localInbox, signIn } from "../../auth";
import { currentMember } from "../../lib/access";
import { basePath } from "../../paths";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  if (await currentMember()) redirect("/workspace");
  const { sent, error } = await searchParams;
  return (
    <section className="wrap desk">
      <p className="kicker">MIT 6.S190</p>
      <h1>Course sign in</h1>
      <p>Use the email address on the course roster.</p>
      {sent && (
        <p role="status">
          If your address has course access, check {localInbox ? "the local review inbox" : "your email"} for a single-use link. It expires in 15 minutes.
        </p>
      )}
      {error && (
        <p role="alert">
          {error === "AccessDenied"
            ? "Course access was denied. Try again with the Google account whose email is on the instructor list or student roster, or request an email link for that address."
            : error === "Verification"
              ? "This email link has expired or was already used. Request a new link below and open the newest email."
              : "Sign-in was unsuccessful. Try again or request a fresh email link."}
        </p>
      )}
      {googleEnabled && (
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: `${basePath}/workspace` });
          }}
        >
          <button>{error === "AccessDenied" ? "Choose another Google account" : "Continue with Google"}</button>
        </form>
      )}
      {emailEnabled && (
        <form
          className="desk-form"
          action={async (form) => {
            "use server";
            try {
              await signIn("resend", {
                redirect: false,
                email: String(form.get("email")).trim().toLowerCase(),
                redirectTo: `${basePath}/workspace`,
              });
            } catch (error) {
              if (!(error instanceof AuthError)) throw error;
              if (error.type !== "AccessDenied") redirect("/login?error=email");
            }
            redirect("/login?sent=1");
          }}
        >
          <label>
            Email address
            <input required autoComplete="email" type="email" name="email" />
          </label>
          <button>Email me a sign-in link</button>
        </form>
      )}
      {!googleEnabled && !emailEnabled && (
        <p>Course sign-in is awaiting provider configuration.</p>
      )}
      {localInbox && (
        <p>
          <a
            className="text-link"
            href="http://127.0.0.1:58025"
            target="_blank"
            rel="noreferrer"
          >
            Open local review inbox ↗
          </a>
        </p>
      )}
    </section>
  );
}
