import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActor, withApiAuth, HttpError } from "@/lib/auth";
import { getActiveEvents } from "@/services/dataService";
import { DEFAULT_FIELDS } from "@/lib/field-policy";
import { normalizeSheetUrl } from "@/lib/google-sheets";

export const GET = withApiAuth(async (request: NextRequest) => {
  const actor = await getActor();
  if (request.nextUrl.searchParams.get("all") !== "true")
    return NextResponse.json({ events: await getActiveEvents() });
  const events = await prisma.event.findMany({
    where: actor.isSuperAdmin
      ? {}
      : { selectors: { some: { userId: actor.id, isActive: true } } },
    include: {
      selectors: {
        where: actor.isSuperAdmin ? {} : { userId: actor.id, isActive: true },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ events });
});
export const POST = withApiAuth(async (request: NextRequest) => {
  const actor = await getActor();
  const body = await request.json();
  if (typeof body.name !== "string" || !body.name.trim())
    throw new HttpError(400, "Nom requis.");
  if (
    !Number.isSafeInteger(body.quotaParticipants) ||
    body.quotaParticipants <= 0
  )
    throw new HttpError(400, "Quota positif requis.");
  for (const key of ["nbEvalRh", "nbEvalTechnique"])
    if (
      body[key] !== undefined &&
      (!Number.isSafeInteger(body[key]) || body[key] < 0)
    )
      throw new HttpError(400, "Nombre d’évaluations invalide.");
  if ((body.nbEvalRh ?? 1) + (body.nbEvalTechnique ?? 1) < 1)
    throw new HttpError(400, "Demandez au moins une évaluation (RH ou Technique) par candidature.");
  if (body.description !== undefined && typeof body.description !== "string")
    throw new HttpError(400, "Description invalide.");
  if (
    body.googleSheetUrl !== undefined &&
    typeof body.googleSheetUrl !== "string"
  )
    throw new HttpError(400, "Lien invalide.");
  const googleSheetUrl = body.googleSheetUrl === undefined ? undefined : normalizeSheetUrl(body.googleSheetUrl);
  const event = await prisma.$transaction(async (tx) => {
    const saved = await tx.event.create({
      data: {
        name: body.name.trim(),
        quotaParticipants: body.quotaParticipants,
        description: body.description,
        googleSheetUrl,
        nbEvalRh: body.nbEvalRh ?? 1,
        nbEvalTechnique: body.nbEvalTechnique ?? 1,
        createdBy: actor.id,
      },
    });
    for (const selectorType of ["RH", "Technique"] as const)
      await tx.eventFieldVisibility.createMany({ data: DEFAULT_FIELDS[selectorType].map((fieldName) => ({ eventId: saved.id, selectorType, fieldName })) });
    await tx.log.create({
      data: {
        userId: actor.id,
        action: "CREATE_EVENT",
        entityType: "Event",
        entityId: saved.id,
      },
    });
    return saved;
  });
  return NextResponse.json({ event }, { status: 201 });
});
