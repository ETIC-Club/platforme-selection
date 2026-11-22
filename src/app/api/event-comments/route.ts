import { NextRequest, NextResponse } from "next/server";
import {
  getActor,
  withApiAuth,
  requireEventAccess,
  HttpError,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const GET = withApiAuth(async (request: NextRequest) => {
  const eventId = Number(request.nextUrl.searchParams.get("eventId"));
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  return NextResponse.json(
    await prisma.eventComment.findMany({
      where: { eventId },
      include: { user: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
    }),
  );
});
export const POST = withApiAuth(async (request: NextRequest) => {
  const body = await request.json();
  const eventId = Number(body.eventId);
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  if (
    typeof body.comment !== "string" ||
    !body.comment.trim() ||
    body.comment.length > 10000
  )
    throw new HttpError(400, "Commentaire requis (maximum 10 000 caractères).");
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) throw new HttpError(404, "Événement introuvable.");
  const comment = await prisma.eventComment.create({
    data: { eventId, userId: actor.id, comment: body.comment.trim() },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  });
  return NextResponse.json(
    { message: "Comment added successfully.", comment },
    { status: 201 },
  );
});
