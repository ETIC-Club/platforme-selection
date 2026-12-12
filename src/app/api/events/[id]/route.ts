import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActor, withApiAuth, HttpError, lockEvent } from "@/lib/auth";
import { distributeAssignments, eventCoverage } from "@/lib/assignments";
import { rejectShortage, worsens } from "@/lib/assignment-guard";
import { DENY_ALL, safeFieldName } from "@/lib/field-policy";
import { normalizeSheetUrl } from "@/lib/google-sheets";
import { MAX_TRACK_VALUES } from "@/lib/tracks";

export const GET = withApiAuth(
  async (_request: NextRequest, context: RouteContext<"/api/events/[id]">) => {
    const id = (await context.params).id;
    const actor = await getActor();
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        selectors: {
          where: actor.isSuperAdmin ? {} : { userId: actor.id, isActive: true },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
    if (!event) throw new HttpError(404, "Événement introuvable.");
    return NextResponse.json({ event });
  },
);
export const PATCH = withApiAuth(
  async (request: NextRequest, context: RouteContext<"/api/events/[id]">) => {
    const id = (await context.params).id;
    const actor = await getActor();
    const body = await request.json();
    const data: Prisma.EventUpdateInput = {};
    if (body.permissions !== undefined && (!body.permissions || typeof body.permissions !== "object" || Array.isArray(body.permissions)))
      throw new HttpError(400, "Permissions invalides.");
    if (body.permissions) for (const type of ["RH", "Technique"]) {
      if (!Array.isArray(body.permissions[type]) || !body.permissions[type].every(safeFieldName))
        throw new HttpError(400, "Champs de visibilité invalides.");
    }
    if (body.trackField !== undefined) {
      if (body.trackField !== null && !safeFieldName(body.trackField))
        throw new HttpError(400, "Colonne de répartition invalide.");
      data.trackField = body.trackField;
    }
    let trackQuotas: Record<string, number> | undefined;
    if (body.trackQuotas !== undefined) {
      const raw = body.trackQuotas;
      if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length > MAX_TRACK_VALUES ||
        !Object.entries(raw).every(([value, quota]) => safeFieldName(value) && Number.isSafeInteger(quota) && (quota as number) >= 0))
        throw new HttpError(400, "Quotas par groupe invalides.");
      trackQuotas = raw as Record<string, number>;
      data.trackQuotas = trackQuotas;
    }
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim())
        throw new HttpError(400, "Nom requis.");
      data.name = body.name.trim();
    }
    for (const key of [
      "quotaParticipants",
      "nbEvalRh",
      "nbEvalTechnique",
    ] as const) {
      if (body[key] !== undefined) {
        if (
          !Number.isSafeInteger(body[key]) ||
          body[key] < (key === "quotaParticipants" ? 1 : 0)
        )
          throw new HttpError(400, "Quota ou nombre d’évaluations invalide.");
        data[key] = body[key];
      }
    }
    for (const key of ["description", "googleSheetUrl"] as const)
      if (body[key] !== undefined) {
        if (typeof body[key] !== "string")
          throw new HttpError(400, "Texte invalide.");
        data[key] = key === "googleSheetUrl" ? normalizeSheetUrl(body[key]) : body[key];
      }
    if (
      body.status !== undefined &&
      !["en_cours", "termine"].includes(body.status)
    )
      throw new HttpError(400, "Statut invalide.");
    if (body.status === "termine") {
      data.status = "termine";
      data.closedAt = new Date();
    }
    const event = await prisma.$transaction(
      async (tx) => {
        await lockEvent(tx, id);
        if (typeof data.quotaParticipants === "number" && data.quotaParticipants < await tx.candidate.count({ where: { eventId: id, finalStatus: "accepte" } }))
          throw new HttpError(409, "Le quota ne peut pas être inférieur au nombre de participants déjà acceptés.");
        if (trackQuotas) {
          const current = await tx.event.findUniqueOrThrow({ where: { id }, select: { trackField: true } });
          const field = data.trackField !== undefined ? (data.trackField as string | null) : current.trackField;
          if (field) for (const [value, quota] of Object.entries(trackQuotas)) {
            const accepted = await tx.candidate.count({ where: { eventId: id, finalStatus: "accepte", extraData: { path: [field], equals: value } } });
            if (quota < accepted)
              throw new HttpError(409, `Le quota « ${value} » (${quota}) est inférieur aux ${accepted} participants déjà acceptés.`);
          }
        }
        if (body.permissions) {
          await tx.eventFieldVisibility.deleteMany({ where: { eventId: id } });
          for (const selectorType of ["RH", "Technique"] as const) {
            const names: string[] = [...new Set<string>(body.permissions[selectorType])];
            await tx.eventFieldVisibility.createMany({ data: (names.length ? names : [DENY_ALL]).map((fieldName) => ({ eventId: id, selectorType, fieldName })) });
          }
        }
        const before = await eventCoverage(tx, id);
        const updated = await tx.event.update({ where: { id }, data });
        if ((body.nbEvalRh !== undefined || body.nbEvalTechnique !== undefined) && updated.nbEvalRh + updated.nbEvalTechnique < 1)
          throw new HttpError(400, "Demandez au moins une évaluation (RH ou Technique) par candidature.");
        if (updated.status === "en_cours") {
          const after = await distributeAssignments(tx, id, actor.id);
          if (worsens(before, after))
            rejectShortage("Configuration refusée : des candidatures n’auraient plus assez d’évaluateurs.", after);
        }
        await tx.log.create({
          data: {
            userId: actor.id,
            action: "UPDATE_EVENT",
            entityType: "Event",
            entityId: id,
          },
        });
        return updated;
      },
      { timeout: 30000 },
    );
    return NextResponse.json({ event });
  },
);
export const DELETE = withApiAuth(
  async (_request: NextRequest, context: RouteContext<"/api/events/[id]">) => {
    const id = (await context.params).id;
    const actor = await getActor();
    await prisma.$transaction(async (tx) => {
      await lockEvent(tx, id, false);
      await tx.event.update({ where: { id }, data: { archivedAt: new Date() } });
      await tx.log.create({ data: { userId: actor.id, action: "ARCHIVE_EVENT", entityType: "Event", entityId: id } });
    });
    return NextResponse.json({ message: "Événement archivé. Les données et l’historique sont conservés." });
  },
);
