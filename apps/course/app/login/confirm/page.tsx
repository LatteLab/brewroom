import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { basePath } from "../../../paths";

export const metadata: Metadata = {
  title: "Confirm course sign-in",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function ConfirmSignIn({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[]; token?: string | string[] }>;
}) {
  const { email, token } = await searchParams;
  if (typeof email !== "string" || !email || typeof token !== "string" || !token)
    redirect("/login?error=Verification");

  return (
    <section className="wrap desk">
      <p className="kicker">MIT 6.S190</p>
      <h1>Confirm course sign-in</h1>
      <p>Continue as <strong>{email}</strong> to open your course workspace.</p>
      <form method="get" action={`${basePath}/api/auth/callback/resend`}>
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="callbackUrl" value={`${basePath}/workspace`} />
        <button type="submit">Continue to workspace</button>
      </form>
    </section>
  );
}
