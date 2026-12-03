import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/postgres-js";
import { courseDatabase } from "./lib/database";
import { membership } from "./lib/membership";
import { basePath } from "./paths";
import { courseSignInEmail } from "./lib/sign-in-email";

export const authPath = `${basePath}/api/auth`;
const configured = Boolean(
  process.env.AUTH_URL &&
  process.env.AUTH_SECRET &&
  process.env.COURSE_DATABASE_URL,
);
export const googleEnabled =
  configured &&
  Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export const localInbox =
  configured &&
  process.env.NODE_ENV === "development" &&
  !process.env.VERCEL &&
  process.env.COURSE_LOCAL_INBOX === "1" &&
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.AUTH_URL || "https://invalid.invalid").hostname,
  );
export const emailEnabled =
  localInbox ||
  (configured &&
    Boolean(process.env.AUTH_RESEND_KEY && process.env.EMAIL_FROM));

function courseCookie(suffix: string) {
  return {
    name: `course.${suffix}`,
    options: {
      path: basePath,
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.AUTH_URL?.startsWith("https://"),
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  basePath: authPath,
  adapter: DrizzleAdapter(drizzle(courseDatabase())),
  session: { strategy: "jwt" },
  cookies: {
    sessionToken: courseCookie("session-token"),
    callbackUrl: courseCookie("callback-url"),
    csrfToken: courseCookie("csrf-token"),
    pkceCodeVerifier: courseCookie("pkce"),
    state: courseCookie("state"),
    nonce: courseCookie("nonce"),
  },
  providers: [
    ...(googleEnabled
      ? [Google({
          allowDangerousEmailAccountLinking: true,
          authorization: { params: { prompt: "select_account" } },
        })]
      : []),
    ...(emailEnabled
      ? [
          Resend({
            apiKey: localInbox ? "local-inbox" : process.env.AUTH_RESEND_KEY,
            from: process.env.EMAIL_FROM,
            maxAge: 15 * 60,
            async sendVerificationRequest(params) {
              const { identifier } = params;
              const confirmation = new URL(`${basePath}/login/confirm`, params.url);
              confirmation.searchParams.set("email", identifier);
              confirmation.searchParams.set("token", params.token);
              const message = courseSignInEmail(confirmation);
              if (!localInbox) {
                const response = await fetch("https://api.resend.com/emails", {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${params.provider.apiKey}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({ from: params.provider.from, to: identifier, ...message }),
                });
                if (!response.ok) throw new Error(`Course sign-in email failed (HTTP ${response.status}).`);
                return;
              }
              const response = await fetch("http://127.0.0.1:58025/api/v1/send", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  From: { Email: "course@example.test" },
                  To: [{ Email: identifier }],
                  Subject: message.subject,
                  HTML: message.html,
                  Text: message.text,
                }),
              });
              if (!response.ok) throw new Error("Local course inbox is unavailable.");
            },
          }),
        ]
      : []),
  ],
  pages: {
    signIn: `${basePath}/login`,
    error: `${basePath}/login`,
    verifyRequest: `${basePath}/login?sent=1`,
  },
  callbacks: {
    redirect({ url, baseUrl }) {
      const origin = new URL(process.env.AUTH_URL || baseUrl).origin;
      const target = new URL(url, origin);
      // All course sign-ins land in the workspace. Sign-out returns to the login form.
      const path =
        target.pathname === `${basePath}/login` ? "login" : "workspace";
      return `${origin}${basePath}/${path}`;
    },
    async signIn({ user, account, profile }) {
      if (account?.provider === "google" && profile?.email_verified !== true)
        return false;
      return Boolean(user.email && (await membership(user.email)));
    },
  },
}));
