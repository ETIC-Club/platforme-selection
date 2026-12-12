import { isUuid } from "@/lib/uuid";
import {
  getActor,
  candidateScope,
  visibleFields,
  filterCandidateFields,
  HttpError,
} from "./auth";
import { prisma } from "./prisma";
import { candidateAnswers, type CandidateAnswer } from "./candidate-content";

export interface CandidateDetailEvaluation {
  selectorName: string;
  selectorType: "RH" | "Technique";
  decision: "accepter" | "rejeter" | "en_attente" | null;
  comment: string | null;
  evaluatedAt: string | null; // ISO string - dates get serialized to strings once they cross into JSON
  history?: Array<{ id: string; previousDecision: string | null; newDecision: string | null; previousComment: string | null; newComment: string | null; modifiedAt: string; modifiedBy: string | null }>;
}

export interface CandidateDetail {
  eventId: string;
  id: string;
  fullName: string;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  telephone: string | null;
  extraData: Record<string, unknown> | null;
  /** Visible CSV answers in the column order of the imported file. */
  answers: CandidateAnswer[];
  evaluations: CandidateDetailEvaluation[];
  createdAt: string;
  finalStatus: string | null;
}

/**
 * Walks the same chain as getCandidates() (Candidate -> Assignment ->
 * Evaluation) but also reaches one hop further, into EventSelector -> User,
 * to get the human name and RH/Technique label for whoever did the
 * evaluating. That's why the `include` here is one level deeper than the
 * one in candidates.ts.
 */
export async function getCandidateDetail(
  candidateId: string,
): Promise<CandidateDetail | null> {
  if (!isUuid(candidateId))
    throw new HttpError(400, "Identifiant invalide.");
  const actor = await getActor();
  const raw = await prisma.candidate.findFirst({
    where: { id: candidateId, ...candidateScope(actor) },
    include: {
      importBatch: { select: { columns: true } },
      assignments: {
        where: actor.isSuperAdmin
          ? {}
          : { eventSelector: { userId: actor.id, isActive: true } },
        include: {
          evaluation: { include: { history: { orderBy: { modifiedAt: "desc" } } } },
          eventSelector: {
            include: { user: true },
          },
        },
      },
    },
  });

  if (!raw) return null;
  const candidate = filterCandidateFields(
    raw,
    await visibleFields(actor, raw.eventId),
  );

  const evaluations: CandidateDetailEvaluation[] = candidate.assignments.map(
    (a) => ({
      selectorName: a.eventSelector.user.fullName ?? a.eventSelector.user.email,
      selectorType: a.eventSelector.selectorType,
      decision: a.evaluation?.decision ?? null,
      comment: a.evaluation?.comment ?? null,
      evaluatedAt: a.evaluation?.evaluatedAt?.toISOString() ?? null,
      history: a.evaluation?.history.map((h) => ({ id: h.id, previousDecision: h.previousDecision, newDecision: h.newDecision, previousComment: h.previousComment, newComment: h.newComment, modifiedAt: h.modifiedAt.toISOString(), modifiedBy: h.modifiedBy })) ?? [],
    }),
  );

  return {
    eventId: candidate.eventId,
    id: candidate.id,
    fullName:
      [candidate.prenom, candidate.nom].filter(Boolean).join(" ") ||
      "(no name)",
    email: candidate.email,
    telephone: candidate.telephone,
    // Prisma's Json fields come back typed as `JsonValue` - this cast just
    // tells TypeScript "trust me, it's a plain object", which it is here
    // since that's how extraData gets stored from the CSV import.
    extraData: candidate.extraData as Record<string, unknown> | null,
    answers: candidateAnswers((candidate.extraData ?? {}) as Record<string, unknown>, raw.importBatch?.columns),
    evaluations,
    nom: candidate.nom,
    prenom: candidate.prenom,
    createdAt: candidate.createdAt.toISOString(),
    finalStatus: candidate.finalStatus,
  };
}
