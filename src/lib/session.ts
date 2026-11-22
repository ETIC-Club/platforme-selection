import { SignJWT, jwtVerify } from "jose";
export const SESSION_COOKIE = "session";
export type SessionPayload = {
  userId: number;
  email: string;
  isSuperAdmin: boolean;
};
function sessionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return new TextEncoder().encode(secret);
}
export async function signSession(payload: SessionPayload) {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(sessionKey());
}
export async function verifySession(
  token: string,
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, sessionKey(), {
      algorithms: ["HS256"],
    });
    if (
      !Number.isSafeInteger(payload.userId) ||
      Number(payload.userId) <= 0 ||
      typeof payload.email !== "string"
    )
      return null;
    return {
      userId: Number(payload.userId),
      email: payload.email,
      isSuperAdmin: payload.isSuperAdmin === true,
    };
  } catch {
    return null;
  }
}
