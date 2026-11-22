import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";
import { DEV_ACTOR_COOKIE, getActor, HttpError, apiError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const actor = await getActor(request);
    await prisma.log.create({ data: { userId: actor.id, action: "LOGOUT", entityType: "User", entityId: actor.id } });
  } catch (error) {
    if (!(error instanceof HttpError && error.status === 401)) return apiError(error);
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(DEV_ACTOR_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
