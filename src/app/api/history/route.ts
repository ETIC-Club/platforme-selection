import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiAuth, HttpError } from "@/lib/auth";

export const GET = withApiAuth(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.trim().toLowerCase() ?? "";
  const category = params.get("category")?.toLowerCase() ?? "all";
  const dates: { gte?: Date; lte?: Date } = {};
  for (const [parameter, key, suffix] of [
    ["startDate", "gte", "T00:00:00.000Z"],
    ["endDate", "lte", "T23:59:59.999Z"],
  ] as const) {
    const value = params.get(parameter);
    if (value) {
      const date = new Date(value + suffix);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || isNaN(date.getTime()))
        throw new HttpError(400, "Date invalide.");
      dates[key] = date;
    }
  }
  const events = await prisma.event.findMany({
    where: {
      status: "termine",
      ...(Object.keys(dates).length ? { createdAt: dates } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { _count: { select: { candidates: true } } },
    orderBy: { createdAt: "desc" },
  });
  const counts = await prisma.candidate.groupBy({
    by: ["eventId", "finalStatus"],
    where: { eventId: { in: events.map((e) => e.id) } },
    _count: true,
  });
  const eventIds = events.map((event) => event.id);
  const evaluations = eventIds.length
    ? await prisma.$queryRaw<Array<{ eventId: number; count: number }>>`
    SELECT c.event_id AS "eventId", COUNT(*)::int AS count
    FROM evaluations e JOIN assignments a ON a.id = e.assignment_id JOIN candidates c ON c.id = a.candidate_id
    WHERE c.event_id IN (${Prisma.join(eventIds)}) GROUP BY c.event_id
  `
    : [];
  const evaluationCounts = new Map(
    evaluations.map((row) => [row.eventId, row.count]),
  );
  return NextResponse.json(
    events
      .map((event) => {
        const text = `${event.name} ${event.description ?? ""}`.toLowerCase();
        const eventCategory = /hackathon|camp/.test(text)
          ? "hackathons"
          : "workshops";
        const acceptedCount =
          counts.find(
            (c) => c.eventId === event.id && c.finalStatus === "accepte",
          )?._count ?? 0;
        const rejectedCount =
          counts.find(
            (c) => c.eventId === event.id && c.finalStatus === "refuse",
          )?._count ?? 0;
        return {
          id: event.id,
          title: event.name,
          subtitle: `${eventCategory === "hackathons" ? "HACKATHON" : "WORKSHOP"} - ${event.createdAt.toLocaleDateString("en-US", { day: "numeric", month: "short" })}`,
          date: event.createdAt.toISOString().split("T")[0],
          required: event.quotaParticipants ?? 0,
          satisfaction: event._count.candidates
            ? Math.round((acceptedCount / event._count.candidates) * 100)
            : 0,
          category: eventCategory,
          candidatesCount: event._count.candidates,
          evaluationsCount: evaluationCounts.get(event.id) ?? 0,
          acceptedCount,
          rejectedCount,
        };
      })
      .filter((event) => category === "all" || event.category === category),
  );
});
