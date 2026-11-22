import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, HttpError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCandidatesByEvent } from "@/services/candidateService";
export const GET = withApiAuth(
  async (
    _request: NextRequest,
    context: RouteContext<"/api/events/[id]/candidates">,
  ) => {
    const eventId = Number((await context.params).id);
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { name: true, status: true },
    });
    if (!event) throw new HttpError(404, "Événement introuvable.");
    return NextResponse.json({
      candidates: await getCandidatesByEvent(eventId),
      eventName: event.name,
      eventStatus: event.status,
    });
  },
);
