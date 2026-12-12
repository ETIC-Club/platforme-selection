import { getActor, HttpError, requireAdmin, requireEventAccess } from "./auth";
import { prisma } from "./prisma";
import { compareRanking, evaluationScore, parseTrackQuotas, trackValueOf } from "./tracks";

export interface RankedCandidate {
  id: string;
  name: string;
  email: string | null;
  track: string | null;
  score: number | null;
  accepts: number;
  rejects: number;
  pending: number;
  decided: number;
  required: number;
  comments: number;
  finalStatus: "en_attente" | "accepte" | "refuse" | null;
}

/**
 * The coordinators' selection sheet: every candidate of the event, best
 * evaluated first. Final decisions stay manual; this only orders and counts.
 */
export async function getRanking(eventId: string) {
  const actor = await getActor();
  requireAdmin(actor);
  requireEventAccess(actor, eventId);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: { candidates: { orderBy: [{ csvRowNumber: "asc" }, { id: "asc" }], include: { assignments: { include: { evaluation: true } } } } },
  });
  if (!event) throw new HttpError(404, "Événement introuvable.");
  const quotas = parseTrackQuotas(event.trackQuotas);
  const required = event.nbEvalRh + event.nbEvalTechnique;
  const candidates = event.candidates
    .map((candidate, order) => {
      const evaluations = candidate.assignments.map((a) => a.evaluation).filter((e) => e !== null);
      return {
        order,
        id: candidate.id,
        name: [candidate.prenom, candidate.nom].filter(Boolean).join(" ") || candidate.email || `Candidature ${order + 1}`,
        email: candidate.email,
        track: trackValueOf(candidate.extraData, event.trackField),
        ...evaluationScore(evaluations.map((e) => e.decision)),
        required,
        comments: evaluations.filter((e) => e.comment?.trim()).length,
        finalStatus: candidate.finalStatus,
      };
    })
    .sort(compareRanking)
    .map((candidate): RankedCandidate => {
      const { order, ...rest } = candidate;
      void order; // only used to break ties
      return rest;
    });
  const values = [...new Set([...Object.keys(quotas), ...candidates.map((c) => c.track).filter((v): v is string => v !== null)])];
  const tracks = event.trackField
    ? values.map((value) => {
        const members = candidates.filter((c) => c.track === value);
        return { value, quota: quotas[value] ?? null, candidates: members.length, accepted: members.filter((c) => c.finalStatus === "accepte").length };
      })
    : [];
  return {
    event: { id: event.id, name: event.name, status: event.status, quotaParticipants: event.quotaParticipants, trackField: event.trackField },
    accepted: candidates.filter((c) => c.finalStatus === "accepte").length,
    tracks,
    candidates,
  };
}
