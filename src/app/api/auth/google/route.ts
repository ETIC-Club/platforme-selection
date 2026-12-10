import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { appUrl, googleClient, googleConfig, OAUTH_STATE_COOKIE } from "@/lib/google-oauth";

// Starts Google sign-in: remembers a random state in a short-lived cookie and
// redirects the browser to Google's consent screen.
export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config)
    return NextResponse.redirect(new URL("/login?error=config", appUrl(request)));

  const state = randomBytes(32).toString("base64url");
  const url = googleClient(config, request).generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    prompt: "select_account",
  });

  const response = NextResponse.redirect(url);
  // SameSite=Lax: the cookie must come back on Google's top-level redirect.
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 60 * 10,
  });
  return response;
}
