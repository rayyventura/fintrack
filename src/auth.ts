import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { getDb } from "@/server/db";
import { authAccounts, sessions, users, verificationTokens } from "@/server/db/schema";

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: authAccounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [GitHub],
  session: { strategy: "database", maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  pages: { signIn: "/signin", error: "/signin" },
  trustHost: true,
  callbacks: {
    signIn({ user, profile }) {
      const emails = envList("ALLOWED_EMAILS");
      const logins = envList("ALLOWED_GITHUB_USERS");
      if (emails.length === 0 && logins.length === 0) return true;
      const login = typeof profile?.login === "string" ? profile.login.toLowerCase() : null;
      if (login && logins.includes(login)) return true;
      return !!user.email && emails.includes(user.email.toLowerCase());
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
}));
