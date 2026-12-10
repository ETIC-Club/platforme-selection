// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { isUuid } from "@/lib/uuid";
import { signSession, verifySession } from "@/lib/session";
import { testId } from "./fixtures";
import { SignJWT } from "jose";

describe("UUID identity boundaries", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("accepts UUIDs and refuses coercion, partial matches and non-string identifiers", () => {
    expect(isUuid(testId(1))).toBe(true);
    expect(isUuid("A9E3F0B1-8281-4EA1-8E32-E1B12142C6B1")).toBe(true);
    for (const value of [1, 0, null, undefined, {}, "1", "", `${testId(1)}extra`, ` ${testId(1)}`, "not-a-uuid"])
      expect(isUuid(value)).toBe(false);
  });
  it("round trips UUID sessions and rejects formerly numeric JWT identities", async () => {
    vi.stubEnv("SESSION_SECRET", "uuid-test-session-secret-with-32-characters");
    const payload = { userId: testId(9), email: "uuid@example.test", isSuperAdmin: false };
    expect(await verifySession(await signSession(payload))).toEqual(payload);
    const legacy = await new SignJWT({ ...payload, userId: 9 }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
    expect(await verifySession(legacy)).toBeNull();
  });
});
