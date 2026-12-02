import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/postgres-js";
import { courseDatabase } from "./lib/database";
import { membership } from "./lib/membership";
import { basePath } from "./paths";

export const authPath = `${basePath}/api/auth`;
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export const localInbox = process.env.NODE_ENV === "development" && !process.env.VERCEL &&
  process.env.COURSE_LOCAL_INBOX === "1" &&
  ["127.0.0.1", "localhost"].includes(new URL(process.env.AUTH_URL || "https://invalid.invalid").hostname);
export const emailEnabled = localInbox || Boolean(process.env.AUTH_RESEND_KEY && process.env.EMAIL_FROM);

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  basePath: authPath,
  adapter: DrizzleAdapter(drizzle(courseDatabase())),
  session: { strategy: "jwt" },
  cookies: {
    sessionToken: {
      name: "course.session-token",
      options: { httpOnly: true, sameSite: "lax", path: basePath, secure: process.env.AUTH_URL?.startsWith("https://") },
    },
  },
  providers: [
    ...(googleEnabled ? [Google({ allowDangerousEmailAccountLinking: true })] : []),
    ...(emailEnabled ? [Resend({
      apiKey: localInbox ? "local-inbox" : process.env.AUTH_RESEND_KEY,
      from: process.env.EMAIL_FROM,
      maxAge: 15 * 60,
      ...(localInbox && {
        async sendVerificationRequest({ identifier, url }) {
          const response = await fetch("http://127.0.0.1:58025/api/v1/send", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              From: { Email: "course@example.test" }, To: [{ Email: identifier }],
              Subject: "Sign in to MIT 6.S190", Text: `Open this sign-in link within 15 minutes:\n\n${url}`,
            }),
          });
          if (!response.ok) throw new Error("Local course inbox is unavailable.");
        },
      }),
    })] : []),
  ],
  pages: { signIn: `${basePath}/login`, error: `${basePath}/login`, verifyRequest: `${basePath}/login?sent=1` },
  callbacks: {
    redirect({ url, baseUrl }) {
      const origin = new URL(process.env.AUTH_URL || baseUrl).origin;
      const target = new URL(url, origin);
      // All course sign-ins land in the workspace. Sign-out returns to the login form.
      const path = target.pathname === `${basePath}/login` ? "login" : "workspace";
      return `${origin}${basePath}/${path}`;
    },
    async signIn({ user, account, profile }) {
      if (account?.provider === "google" && profile?.email_verified !== true) return false;
      return Boolean(user.email && await membership(user.email));
    },
  },
}));
