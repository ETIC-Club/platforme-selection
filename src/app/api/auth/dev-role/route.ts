import { NextResponse } from "next/server";
import { apiError, DEV_ACTOR_COOKIE, HttpError, isDevAuthEnabled } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (!isDevAuthEnabled()) return new Response(null, { status: 404 });
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin)
      throw new HttpError(403, "Origine non autorisée.");
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new HttpError(400, "Objet JSON requis.");
    const { role } = body;
    if (!["SUPER_ADMIN", "SELECTOR_RH", "SELECTOR_TECHNIQUE"].includes(role))
      throw new HttpError(400, "Rôle invalide.");
    const selectorType = role === "SELECTOR_RH" ? "RH" : "Technique";
    const user = await prisma.user.findFirst({
      where: {
        isActive: true,
        isSuperAdmin: role === "SUPER_ADMIN",
        ...(role === "SUPER_ADMIN" ? {} : {
          OR: [
            { selectorType },
            { selectorType: null, eventSelectors: { some: { selectorType, isActive: true } } },
          ],
        }),
      },
      orderBy: { id: "asc" },
    });
    if (!user) throw new HttpError(404, "Aucun compte actif pour ce rôle. Exécutez le seed.");
    const response = NextResponse.json({ ok: true });
    response.cookies.set(DEV_ACTOR_COOKIE, String(user.id), {
      httpOnly: true, sameSite: "strict", path: "/", maxAge: 60 * 60 * 24,
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}
