// @vitest-environment node
import { testId } from "./fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), findFirst: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: mocks.findUnique, findFirst: mocks.findFirst } },
}));
vi.mock("@/lib/session", () => ({
  SESSION_COOKIE: "session",
  verifySession: mocks.verify,
}));
import { getActor } from "@/lib/auth";
import { POST } from "@/app/api/auth/dev-role/route";

describe("development authentication bypass", () => {
  const request = new Request("http://localhost:3000/api/events");
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTH_BYPASS", "true");
    vi.stubEnv("DEV_AUTH_EMAIL", " Admin@etic-club.net ");
    mocks.findUnique.mockResolvedValue({ id: testId(1), isActive: true });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("resolves the configured existing user without a cookie", async () => {
    await expect(getActor(request)).resolves.toMatchObject({ id: testId(1) });
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { email: "admin@etic-club.net" },
      include: { eventSelectors: true },
    });
  });

  it.each(["production", "test"])("ignores the flag in %s", async (mode) => {
    vi.stubEnv("NODE_ENV", mode);
    await expect(getActor(request)).rejects.toMatchObject({ status: 401 });
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it("requires explicit opt in", async () => {
    vi.stubEnv("DEV_AUTH_BYPASS", "false");
    await expect(getActor(request)).rejects.toMatchObject({ status: 401 });
  });

  it("requires a configured email", async () => {
    vi.stubEnv("DEV_AUTH_EMAIL", "");
    await expect(getActor(request)).rejects.toMatchObject({ status: 401 });
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it.each([null, { id: testId(1), isActive: false }])("rejects unavailable users: %j", async (user) => {
    mocks.findUnique.mockResolvedValue(user);
    await expect(getActor(request)).rejects.toMatchObject({ status: 401 });
  });

  it("preserves the signed-in identity when a session exists", async () => {
    mocks.verify.mockResolvedValue({ userId: testId(9) });
    mocks.findUnique.mockResolvedValue({ id: testId(9), isActive: true });
    await expect(getActor(new Request(request, {
      headers: { cookie: "session=valid" },
    }))).resolves.toMatchObject({ id: testId(9) });
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: testId(9) },
      include: { eventSelectors: true },
    });
  });

  it("keeps the selected development identity across requests", async () => {
    mocks.findUnique.mockResolvedValue({ id: testId(4), isActive: true, isSuperAdmin: false });
    const selected = new Request(request, { headers: { cookie: `etic_dev_actor=${testId(4)}` } });
    await expect(getActor(selected)).resolves.toMatchObject({ id: testId(4), isSuperAdmin: false });
    await expect(getActor(selected)).resolves.toMatchObject({ id: testId(4) });
    expect(mocks.findUnique).toHaveBeenLastCalledWith({
      where: { id: testId(4) }, include: { eventSelectors: true },
    });
  });

  it("ignores the selected development identity in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(getActor(new Request(request, {
      headers: { cookie: `etic_dev_actor=${testId(1)}` },
    }))).rejects.toMatchObject({ status: 401 });
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  const switchRequest = (role: string, origin = "http://localhost:3000") =>
    new Request("http://localhost:3000/api/auth/dev-role", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ role }),
    });

  it.each(["SELECTOR_RH", "SELECTOR_TECHNIQUE", "SUPER_ADMIN"])("switches to an existing %s account", async (role) => {
    mocks.findFirst.mockResolvedValue({ id: testId(4) });
    const response = await POST(switchRequest(role));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain(`etic_dev_actor=${testId(4)}`);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({
      isActive: true, isSuperAdmin: role === "SUPER_ADMIN",
    });
  });

  it("disables switching in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await POST(switchRequest("SUPER_ADMIN"))).status).toBe(404);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rejects cross-origin switches", async () => {
    expect((await POST(switchRequest("SUPER_ADMIN", "https://other.example"))).status).toBe(403);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("reports unavailable accounts without changing identity", async () => {
    mocks.findFirst.mockResolvedValue(null);
    const response = await POST(switchRequest("SELECTOR_RH"));
    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
