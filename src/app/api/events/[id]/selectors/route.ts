import { NextRequest, NextResponse } from "next/server";
import { getActor, withApiAuth, HttpError, lockEvent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distributeAssignments } from "@/lib/assignments";

export const GET = withApiAuth(
  async (
    _request: NextRequest,
    context: RouteContext<"/api/events/[id]/selectors">,
  ) => {
    const eventId = Number((await context.params).id);
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new HttpError(404, "Événement introuvable.");
    const rows = await prisma.eventSelector.findMany({
      where: { eventId, isActive: true, user: { isActive: true } },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        assignments: { include: { evaluation: true } },
      },
      orderBy: { addedAt: "desc" },
    });
    return NextResponse.json({
      selectors: rows.map((s) => ({
        ...s,
        assignments: undefined,
        reviewedCount: s.assignments.filter((a) => a.evaluation?.decision)
          .length,
        assignedCount: s.assignments.length,
      })),
    });
  },
);
export const POST = withApiAuth(
  async (
    request: NextRequest,
    context: RouteContext<"/api/events/[id]/selectors">,
  ) => {
    const eventId = Number((await context.params).id);
    const actor = await getActor();
    const body = await request.json();
    if (
      typeof body.email !== "string" ||
      !["RH", "Technique"].includes(body.selectorType)
    )
      throw new HttpError(400, "Email et type de sélecteur requis.");
    // Omitted, null or empty: automatic capacity.
    const targetCandidates = body.targetCandidates === undefined || body.targetCandidates === null || body.targetCandidates === ""
      ? null : Number(body.targetCandidates);
    if (targetCandidates !== null && (!Number.isSafeInteger(targetCandidates) || targetCandidates < 1))
      throw new HttpError(400, "Quota invalide.");
    const selector = await prisma.$transaction(
      async (tx) => {
        await lockEvent(tx, eventId);
        const user = await tx.user.findUnique({
          where: { email: body.email.trim().toLowerCase() },
          include: { eventSelectors: { where: { isActive: true } } },
        });
        if (!user || !user.isActive)
          throw new HttpError(404, "Créez d’abord cet utilisateur.");
        if (user.isSuperAdmin)
          throw new HttpError(
            400,
            "Un administrateur ne participe pas à la sélection.",
          );
        if (
          (user.selectorType ?? user.eventSelectors[0]?.selectorType) &&
          (user.selectorType ?? user.eventSelectors[0]?.selectorType) !==
            body.selectorType
        )
          throw new HttpError(
            400,
            "Le type doit correspondre au rôle de l’utilisateur.",
          );
        const key = {
          eventId,
          userId: user.id,
          selectorType: body.selectorType as "RH" | "Technique",
        };
        const existing = await tx.eventSelector.findUnique({
          where: { eventId_userId_selectorType: key },
        });
        if (existing?.isActive)
          throw new HttpError(409, "Sélecteur déjà actif.");
        const saved = await tx.eventSelector.upsert({
          where: { eventId_userId_selectorType: key },
          create: { ...key, targetCandidates, addedBy: actor.id },
          update: { isActive: true, targetCandidates },
        });
        await tx.log.create({ data: { userId: actor.id, action: existing ? "REACTIVATE_SELECTOR" : "CREATE_SELECTOR", entityType: "EventSelector", entityId: saved.id,
          details: { eventId, selectorType: saved.selectorType, targetCandidates } } });
        await distributeAssignments(tx, eventId, actor.id);
        return tx.eventSelector.findUniqueOrThrow({
          where: { id: saved.id },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
            _count: { select: { assignments: true } },
          },
        });
      },
      { timeout: 30000 },
    );
    return NextResponse.json(
      {
        selector: {
          ...selector,
          reviewedCount: 0,
          assignedCount: selector._count.assignments,
        },
      },
      { status: 201 },
    );
  },
);
