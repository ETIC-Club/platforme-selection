// @vitest-environment node
import { testId } from "./fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  options: vi.fn(),
  generateAuthUrl: vi.fn(),
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  logCreate: vi.fn(),
}));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    constructor(options: unknown) { mocks.options(options); }
    generateAuthUrl = mocks.generateAuthUrl;
    getToken = mocks.getToken;
    verifyIdToken = mocks.verifyIdToken;
  },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, update: mocks.update },
    log: { create: mocks.logCreate },
  },
}));
import { GET as start } from "@/app/api/auth/google/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";

const user = { id: testId(7), email: "oi_lekhchine@esi.dz", fullName: null, isActive: true, isSuperAdmin: true, googleId: null };
const googleProfile = { sub: "google-sub-1", email: "OI_Lekhchine@esi.dz", email_verified: true, name: "Lekhchine" };

function callbackRequest(query: string, stateCookie?: string) {
  return new NextRequest(`http://internal:3000/api/auth/google/callback?${query}`, {
    headers: stateCookie ? { cookie: `google_oauth_state=${stateCookie}` } : {},
  });
}
const location = (response: Response) => response.headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GOOGLE_CLIENT_ID", "client-id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret");
  vi.stubEnv("APP_URL", "https://selection.example.com/");
  vi.stubEnv("SESSION_SECRET", "x".repeat(32));
  mocks.generateAuthUrl.mockReturnValue("https://accounts.google.com/o/oauth2/v2/auth?mock");
  mocks.getToken.mockResolvedValue({ tokens: { id_token: "id-token" } });
  mocks.verifyIdToken.mockResolvedValue({ getPayload: () => googleProfile });
  mocks.findUnique.mockImplementation(async ({ where }) => (where.email === user.email ? user : null));
  mocks.update.mockImplementation(async ({ data }) => ({ ...user, ...data }));
});
afterEach(() => vi.unstubAllEnvs());

describe("Google sign-in start", () => {
  it("redirects to Google with a state remembered in an HttpOnly cookie", async () => {
    const response = await start(new NextRequest("http://internal:3000/api/auth/google"));
    expect(response.status).toBe(307);
    expect(location(response)).toBe("https://accounts.google.com/o/oauth2/v2/auth?mock");
    const { state } = mocks.generateAuthUrl.mock.calls[0][0];
    expect(state).toMatch(/^[\w-]{40,}$/);
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain(`google_oauth_state=${state}`);
    expect(cookie).toContain("HttpOnly");
    // The redirect URI uses the public APP_URL, not the internal request host.
    expect(mocks.options).toHaveBeenCalledWith(expect.objectContaining({
      clientSecret: "client-secret",
      redirectUri: "https://selection.example.com/api/auth/google/callback",
    }));
  });

  it("reports missing configuration on the login page", async () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    const response = await start(new NextRequest("http://internal:3000/api/auth/google"));
    expect(location(response)).toBe("https://selection.example.com/login?error=config");
    expect(mocks.generateAuthUrl).not.toHaveBeenCalled();
  });
});

describe("Google sign-in callback", () => {
  it("exchanges the code, links the account and opens a session", async () => {
    const response = await callback(callbackRequest("code=abc&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/events");
    expect(mocks.getToken).toHaveBeenCalledWith("abc");
    expect(mocks.verifyIdToken).toHaveBeenCalledWith({ idToken: "id-token", audience: "client-id" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: user.id },
      data: expect.objectContaining({ googleId: "google-sub-1", fullName: "Lekhchine" }),
    }));
    const cookies = response.headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/session=[\w-]+\.[\w-]+\.[\w-]+/);
    expect(cookies).toContain("google_oauth_state=;");
  });

  it.each([
    ["a missing state cookie", "code=abc&state=s1", undefined],
    ["a different state", "code=abc&state=s1", "other"],
    ["a missing code", "state=s1", "s1"],
  ])("rejects %s without contacting Google", async (_case, query, cookie) => {
    const response = await callback(callbackRequest(query, cookie));
    expect(location(response)).toBe("https://selection.example.com/login?error=state");
    expect(mocks.getToken).not.toHaveBeenCalled();
  });

  it("reports a cancelled consent", async () => {
    const response = await callback(callbackRequest("error=access_denied&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/login?error=cancelled");
  });

  it("refuses emails that are not registered", async () => {
    mocks.findUnique.mockResolvedValue(null);
    const response = await callback(callbackRequest("code=abc&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/login?error=unauthorized");
    expect(response.headers.getSetCookie().join("\n")).not.toMatch(/session=/);
  });

  it("refuses unverified Google emails", async () => {
    mocks.verifyIdToken.mockResolvedValue({ getPayload: () => ({ ...googleProfile, email_verified: false }) });
    const response = await callback(callbackRequest("code=abc&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/login?error=unauthorized");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses a Google account already linked to another user", async () => {
    mocks.findUnique.mockImplementation(async ({ where }) =>
      where.email ? user : { ...user, id: testId(8) });
    const response = await callback(callbackRequest("code=abc&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/login?error=conflict");
  });

  it("reports a failed code exchange", async () => {
    mocks.getToken.mockRejectedValue(new Error("invalid_grant"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await callback(callbackRequest("code=abc&state=s1", "s1"));
    expect(location(response)).toBe("https://selection.example.com/login?error=failed");
  });
});
