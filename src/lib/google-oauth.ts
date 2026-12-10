import { OAuth2Client } from "google-auth-library";

// Google OAuth authorization-code flow: the browser is redirected to Google,
// which sends it back to the callback with a one-time code that the server
// exchanges, using the client secret, for an ID token.
export const OAUTH_STATE_COOKIE = "google_oauth_state";
export const CALLBACK_PATH = "/api/auth/google/callback";

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

// Behind a reverse proxy the request may arrive as plain http on an internal
// host, so the public address comes from APP_URL when it is set.
export function appUrl(request: Request) {
  return (process.env.APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
}

export function googleClient(
  config: { clientId: string; clientSecret: string },
  request: Request,
) {
  return new OAuth2Client({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: appUrl(request) + CALLBACK_PATH,
  });
}
