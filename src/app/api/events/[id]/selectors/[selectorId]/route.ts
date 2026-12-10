import { isUuid } from "@/lib/uuid";
import { NextRequest, NextResponse } from "next/server";
import { getActor, withApiAuth, HttpError, lockEvent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distributeAssignments, eventCoverage } from "@/lib/assignments";
import { rejectShortage, worsens } from "@/lib/assignment-guard";

export const PATCH = withApiAuth(
  async (
    request: NextRequest,
    context: RouteContext<"/api/events/[id]/selectors/[selectorId]">,
  ) => {
    const params = await context.params;
    const eventId = params.id;
    const id = params.selectorId;
    if (!isUuid(id)) throw new HttpError(400, "Identifiant de sélecteur invalide.");
    const body = await request.json();
    const actor = await getActor();
    if (body.isActive !== undefined && typeof body.isActive !== "boolean")
      throw new HttpError(400, "État invalide.");
    if (body.targetCandidates !== undefined && body.targetCandidates !== null && (!Number.isSafeInteger(body.targetCandidates) || body.targetCandidates < 1))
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
      const before = await eventCoverage(tx, eventId);
      if (before.selectionStarted && typeof body.targetCandidates === "number") {
        const assigned = await tx.assignment.count({ where: { eventSelectorId: id } });
        if (body.targetCandidates < assigned)
          throw new HttpError(409, `La sélection a commencé : ce sélecteur a déjà ${assigned} candidature(s), la capacité ne peut pas être inférieure.`);
      }
      const updated = await tx.eventSelector.update({
        where: { id },
        data: { isActive: body.isActive, targetCandidates: body.targetCandidates },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      });
      await tx.log.create({ data: { userId: actor.id, action: "UPDATE_SELECTOR", entityType: "EventSelector", entityId: id,
        details: { eventId, isActive: updated.isActive, targetCandidates: updated.targetCandidates } } });
      const after = await distributeAssignments(tx, eventId, actor.id);
      // Once evaluations exist, an administrator must still be able to remove someone.
      if (worsens(before, after) && !(before.selectionStarted && body.isActive === false))
        rejectShortage("Modification refusée : des candidatures n’auraient plus assez d’évaluateurs.", after);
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
    const eventId = params.id;
    const id = params.selectorId;
    if (!isUuid(id)) throw new HttpError(400, "Identifiant de sélecteur invalide.");
    const actor = await getActor();
    const warning = await prisma.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const selector = await tx.eventSelector.findFirst({
        where: { id, eventId },
      });
      if (!selector) throw new HttpError(404, "Sélecteur introuvable.");
      const before = await eventCoverage(tx, eventId);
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
      const after = await distributeAssignments(tx, eventId, actor.id);
      if (!worsens(before, after)) return undefined;
      if (!before.selectionStarted)
        rejectShortage("Retrait refusé : ajoutez d’abord un remplaçant.", after);
      return `Attention, des candidatures n’ont plus assez d’évaluateurs. ${after.reasons.join(" ")}`;
    });
    return NextResponse.json({
      message: "Sélecteur désactivé. Les évaluations sont conservées.",
      warning,
    });
  },
);
