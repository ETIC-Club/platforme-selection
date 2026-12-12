import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiAuth, lockEvent, getActor } from "@/lib/auth";
import { escapeCsv } from "@/lib/csv";
import { trackValueOf } from "@/lib/tracks";

export const POST = withApiAuth(
  async (
    request: NextRequest,
    context: RouteContext<"/api/events/[id]/close">,
  ) => {
    const eventId = (await context.params).id;
    const actor = await getActor();
    const result = await prisma.$transaction(
      async (tx) => {
        await lockEvent(tx, eventId, false);
        const original = await tx.event.findUniqueOrThrow({
          where: { id: eventId },
        });
        const event =
          original.status === "termine"
            ? original
            : await tx.event.update({
                where: { id: eventId },
                data: { status: "termine", closedAt: new Date() },
              });
        const candidates = await tx.candidate.findMany({
          where: { eventId, finalStatus: "accepte" },
          orderBy: [{ csvRowNumber: "asc" }, { id: "asc" }],
          include: {
            assignments: {
              include: {
                evaluation: true,
                eventSelector: { include: { user: true } },
              },
            },
          },
        });
        const closedAt = event.closedAt ?? event.createdAt;
        const track = event.trackField;
        const headers = ["Nom", "Prénom", "Email", "Téléphone", ...(track ? [track] : [])];
        const rows = candidates.map((c) => [c.nom, c.prenom, c.email, c.telephone, ...(track ? [trackValueOf(c.extraData, track)] : [])].map(escapeCsv).join(","));
        await tx.export.create({
          data: {
            eventId,
            exportedBy: actor.id,
            nbCandidatesExported: candidates.length,
          },
        });
        await tx.log.create({ data: { userId: actor.id, action: "EXPORT_CSV", entityType: "Event", entityId: eventId, details: { count: candidates.length } } });
        if (original.status !== "termine")
          await tx.log.create({
            data: {
              userId: actor.id,
              action: "CLOSE_EVENT",
              entityType: "Event",
              entityId: eventId,
            },
          });
        return {
          success: true,
          eventId,
          eventName: event.name,
          acceptedCount: candidates.length,
          totalExported: candidates.length,
          closedAt: closedAt.toISOString(),
          fileName: `candidats_acceptes_${eventId}_${closedAt.toISOString().split("T")[0]}.csv`,
          csvContent:
            "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n"),
        };
      },
      { timeout: 30000 },
    );
    if (request.nextUrl.searchParams.get("download") === "true")
      return new Response(result.csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${result.fileName}"`,
        },
      });
    return NextResponse.json(result);
  },
);
