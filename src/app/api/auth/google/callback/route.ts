import { NextRequest, NextResponse } from "next/server";
import type { TokenPayload } from "google-auth-library";
import { prisma } from "@/lib/prisma";
import { signSession, SESSION_COOKIE } from "@/lib/session";
import { appUrl, googleClient, googleConfig, OAUTH_STATE_COOKIE } from "@/lib/google-oauth";

// Google redirects here with ?code&state. The code is exchanged server-side
// (with the client secret) for an ID token, which identifies the account.
export async function GET(request: NextRequest) {
  const base = appUrl(request);
  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, base));
    response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return response;
  };
  const fail = (code: string) => finish(`/login?error=${code}`);

  const config = googleConfig();
  if (!config) return fail("config");
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail("cancelled");

  // The state must match the one set when sign-in started (CSRF protection).
  const code = params.get("code");
  const state = params.get("state");
  const expected = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (!code || !state || !expected || state !== expected) return fail("state");

  let payload: TokenPayload | undefined;
  try {
    const client = googleClient(config, request);
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) return fail("failed");
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.clientId,
    });
    payload = ticket.getPayload();
  } catch (error) {
    console.error("Google sign-in failed:", error);
    return fail("failed");
  }
  if (!payload?.sub || !payload.email || !payload.email_verified)
    return fail("unauthorized");

  const email = payload.email.toLowerCase().trim();
  const googleId = payload.sub;

  // Only accounts created by an administrator (or seeded) may sign in.
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (!existingUser || !existingUser.isActive) return fail("unauthorized");

  // A Google account may be linked to one user only.
  const conflictingUser = await prisma.user.findUnique({ where: { googleId } });
  if (conflictingUser && conflictingUser.id !== existingUser.id)
    return fail("conflict");

  // Link the Google account on first sign-in and record the login.
  const user = await prisma.user.update({
    where: { id: existingUser.id },
    data: {
      googleId,
      lastLoginAt: new Date(),
      fullName: existingUser.fullName || payload.name || null,
    },
  });
  await prisma.log.create({
    data: { userId: user.id, action: "LOGIN", entityType: "User", entityId: user.id },
  });

  const token = await signSession({
    userId: user.id,
    email: user.email,
    isSuperAdmin: user.isSuperAdmin,
  });
  const response = finish("/events");
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
