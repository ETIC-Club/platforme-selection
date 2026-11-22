import { NextRequest, NextResponse } from "next/server";
import { getActor, withApiAuth, HttpError, lockEvent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distributeAssignments } from "@/lib/assignments";

export const PATCH = withApiAuth(
  async (
    request: NextRequest,
    context: RouteContext<"/api/events/[id]/selectors/[selectorId]">,
  ) => {
    const params = await context.params;
    const eventId = Number(params.id);
    const id = Number(params.selectorId);
    const body = await request.json();
    const actor = await getActor();
    if (body.isActive !== undefined && typeof body.isActive !== "boolean")
      throw new HttpError(400, "État invalide.");
    if (body.targetCandidates !== undefined && (!Number.isSafeInteger(body.targetCandidates) || body.targetCandidates < 1))
      throw new HttpError(400, "Capacité invalide.");
    const selector = await prisma.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const current = await tx.eventSelector.findFirst({
        where: { id, eventId },
      });
      if (!current) throw new HttpError(404, "Sélecteur introuvable.");
      if (
        body.selectorType !== undefined &&
        body.selectorType !== current.selectorType
      )
        throw new HttpError(
          409,
          "Créez une nouvelle participation pour changer de type; les évaluations existantes sont conservées.",
        );
      const updated = await tx.eventSelector.update({
        where: { id },
        data: { isActive: body.isActive, targetCandidates: body.targetCandidates },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      });
      await tx.log.create({ data: { userId: actor.id, action: "UPDATE_SELECTOR", entityType: "EventSelector", entityId: id,
        details: { eventId, isActive: updated.isActive, targetCandidates: updated.targetCandidates } } });
      await distributeAssignments(tx, eventId, actor.id);
      return updated;
    });
    return NextResponse.json({ selector });
  },
);
export const DELETE = withApiAuth(
  async (
    _request: NextRequest,
    context: RouteContext<"/api/events/[id]/selectors/[selectorId]">,
  ) => {
    const params = await context.params;
    const eventId = Number(params.id);
    const id = Number(params.selectorId);
    const actor = await getActor();
    await prisma.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const selector = await tx.eventSelector.findFirst({
        where: { id, eventId },
      });
      if (!selector) throw new HttpError(404, "Sélecteur introuvable.");
      await tx.eventSelector.update({
        where: { id },
        data: { isActive: false },
      });
      await tx.log.create({
        data: {
          userId: actor.id,
          action: "DEACTIVATE_SELECTOR",
          entityType: "EventSelector",
          entityId: id,
        },
      });
      await distributeAssignments(tx, eventId, actor.id);
    });
    return NextResponse.json({
      message: "Sélecteur désactivé. Les évaluations sont conservées.",
    });
  },
);
