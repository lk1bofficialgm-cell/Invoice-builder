import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { hit, clear, ipKey, RateLimited } from "@/lib/rate-limit";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Password",
      credentials: { password: { label: "Password", type: "password" } },
      async authorize(credentials, req) {
        const expected = process.env.AUTH_PASSWORD;
        if (!expected) throw new Error("AUTH_PASSWORD is not configured");
        // 10 tries per 15 minutes per IP, then locked out for the rest of the window
        const key = `brain-login:${ipKey((req?.headers ?? {}) as Record<string, string>)}`;
        try { await hit(key, 10, 15 * 60_000); } catch (e) { if (e instanceof RateLimited) throw new Error(e.message); throw e; }
        if (credentials?.password === expected) { await clear(key); return { id: "owner", name: "Owner" }; }
        return null;
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  secret: process.env.NEXTAUTH_SECRET,
};

export async function requireAuth() {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Not signed in");
  return session;
}
