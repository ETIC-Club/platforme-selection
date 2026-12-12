import { isUuid } from "@/lib/uuid";
import {
  getActor,
  candidateScope,
  requireEventAccess,
  requireAdmin,
  lockEvent,
  HttpError,
  visibleFields,
} from "./auth";
import { prisma } from "./prisma";
import { CandidateStatus, Prisma } from "@prisma/client";
import { parseTrackQuotas, trackValueOf } from "./tracks";

// This is a TypeScript "type alias": it says CandidateStatusFilter can ONLY
// ever be one of these three exact strings. If you typo 'pendng' anywhere,
// TypeScript will refuse to compile — that's the whole point of using it
// instead of a plain `string`.
export type CandidateStatusFilter =
  "none" | "pending" | "accepted" | "refused" | "all";

const STATUS_TO_DB: Record<
  CandidateStatusFilter,
  CandidateStatus | null | undefined
> = {
  none: null,
  pending: "en_attente",
  accepted: "accepte",
  refused: "refuse",
  all: undefined,
};

const PAGE_SIZE = 10;

// An "interface" describes the shape of an object — every CandidateListItem
// MUST have exactly these fields, with these types. This is the shape our
// UI components will actually receive; it's already "flattened" and
// computed, so the components don't need to know about assignments/
// evaluations at all.
export interface CandidateListItem {
  id: string;
  fullName: string;
  email: string | null;
  extraLine: string | null; // the candidate's group (event.trackField), else the legacy `ecole` value
  finalStatus: CandidateStatus | null;
  evaluationsCompleted: number;
  evaluationsRequired: number;
  commentCount: number;
}

export interface CandidatePage {
  items: CandidateListItem[];
  nextCursor: string | null;
  totalMatching: number;
}

interface GetCandidatesArgs {
  eventId: string;
  status: CandidateStatusFilter;
  search?: string;
  cursor?: string | null;
  pageSize?: number;
}

/**
 * Fetches one page of candidates for a given event + status (+ optional
 * search text), using "cursor" pagination: instead of saying "give me page
 * 3", we say "give me everything after candidate #57". This is more robust
 * than offset-based pagination (page numbers shift if a candidate gets
 * added/removed between requests) and is the standard approach for
 * "Load more" style UIs.
 */
export async function getCandidates({
  eventId,
  status,
  search,
  cursor,
  pageSize = PAGE_SIZE,
}: GetCandidatesArgs): Promise<CandidatePage> {
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  const fields = await visibleFields(actor, eventId);
  const finalStatus = STATUS_TO_DB[status];

  const where: Prisma.CandidateWhereInput = {
    eventId,
    ...candidateScope(actor),
    finalStatus,
    ...(search
      ? {
          OR: [
            ...(!fields || fields.has("nom") ? [{ nom: { contains: search, mode: "insensitive" as const } }] : []),
            ...(!fields || fields.has("prenom") ? [{ prenom: { contains: search, mode: "insensitive" as const } }] : []),
            ...(!fields || fields.has("email") ? [{ email: { contains: search, mode: "insensitive" as const } }] : []),
          ],
        }
      : {}),
  };

  // Promise.all runs these three database calls in parallel instead of
  // one-after-another — they don't depend on each other, so there's no
  // reason to wait for one to finish before starting the next.
  const [rows, totalMatching, event] = await Promise.all([
    prisma.candidate.findMany({
      where,
      orderBy: [{ csvRowNumber: "asc" }, { id: "asc" }],
      // cursor pagination: "skip 1, starting right after this id"
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      take: pageSize + 1, // fetch ONE extra row, just to know if there's more after this page
      include: {
        assignments: {
          where: actor.isSuperAdmin
            ? {}
            : { eventSelector: { userId: actor.id, isActive: true } },
          include: { evaluation: true },
        },
      },
    }),
    prisma.candidate.count({ where }),
    prisma.event.findUniqueOrThrow({ where: { id: eventId } }),
  ]);

  const hasMore = rows.length > pageSize;
  const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
  const evaluationsRequired = event.nbEvalRh + event.nbEvalTechnique;

  const items: CandidateListItem[] = pageRows.map((c) => {
    const evaluations = c.assignments
      .map((a) => a.evaluation)
      .filter((e): e is NonNullable<typeof e> => e !== null);

    const evaluationsCompleted = evaluations.filter(
      (e) => e.decision !== null,
    ).length;
    const commentCount = evaluations.filter((e) => !!e.comment?.trim()).length;

    const extraData = c.extraData as Record<string, unknown> | null;
    const ecole = extraData?.ecole && (!fields || fields.has("ecole")) ? String(extraData.ecole) : null;
    const track = event.trackField && (!fields || fields.has(event.trackField)) ? trackValueOf(extraData, event.trackField) : null;

    return {
      id: c.id,
      fullName: [!fields || fields.has("prenom") ? c.prenom : null, !fields || fields.has("nom") ? c.nom : null].filter(Boolean).join(" ") || `Candidat #${c.id}`,
      email: !fields || fields.has("email") ? c.email : null,
      extraLine: track ?? ecole,
      finalStatus: c.finalStatus,
      evaluationsCompleted,
      evaluationsRequired,
      commentCount,
    };
  });

  return {
    items,
    nextCursor: hasMore ? pageRows[pageRows.length - 1].id : null,
    totalMatching,
  };
}

/**
 * Called when the admin picks a decision from the dropdown on the
 * "To be reviewed" page. This directly sets the candidate's finalStatus —
 * it does NOT touch individual selector evaluations, which stay as a
 * separate record of who said what.
 */
export async function setCandidateDecision(
  candidateId: string,
  status: "accepted" | "refused" | "pending" | "none",
) {
  const actor = await getActor();
  requireAdmin(actor);
  if (!isUuid(candidateId))
    throw new HttpError(400, "Identifiant invalide.");
  return prisma.$transaction(async (tx) => {
    const candidate = await tx.candidate.findUnique({
      where: { id: candidateId },
    });
    if (!candidate) throw new HttpError(404, "Candidate not found");
    await lockEvent(tx, candidate.eventId);

    if (status === "accepted" && candidate.finalStatus !== "accepte") {
      const event = await tx.event.findUniqueOrThrow({ where: { id: candidate.eventId } });
      const accepted = await tx.candidate.count({ where: { eventId: candidate.eventId, finalStatus: "accepte" } });
      if (event.quotaParticipants !== null && accepted >= event.quotaParticipants)
        throw new HttpError(409, "Le nombre maximum de participants est atteint.");
      // The event row lock taken above serialises concurrent acceptances in the same group.
      const track = trackValueOf(candidate.extraData, event.trackField);
      const trackQuota = track === null ? undefined : parseTrackQuotas(event.trackQuotas)[track];
      if (track !== null && trackQuota !== undefined) {
        const acceptedInTrack = await tx.candidate.count({ where: {
          eventId: candidate.eventId, finalStatus: "accepte", extraData: { path: [event.trackField!], equals: track },
        } });
        if (acceptedInTrack >= trackQuota)
          throw new HttpError(409, `Le groupe « ${track} » est complet (${trackQuota} participants).`);
      }
    }

    const dbStatus = STATUS_TO_DB[status] ?? null;

    const updated = await tx.candidate.update({
      where: { id: candidateId },
      data: { finalStatus: dbStatus },
    });

    if (candidate.finalStatus !== dbStatus) {
      await tx.log.create({
        data: {
          userId: actor.id,
          action: "UPDATE_CANDIDATE_DECISION",
          entityType: "Candidate",
          entityId: candidateId,
          details: {
            previousStatus: candidate.finalStatus,
            newStatus: dbStatus,
          },
        },
      });
    }

    return updated;
  });
}
