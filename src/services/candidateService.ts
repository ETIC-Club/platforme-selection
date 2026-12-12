import { prisma } from "@/lib/prisma";
import { candidateAnswers, normalizeProjects, type CandidateAnswer } from "@/lib/candidate-content";
import {
  getActor,
  candidateScope,
  requireEventAccess,
  visibleFields,
  filterCandidateFields,
  HttpError,
  lockEvent,
} from "@/lib/auth";

export interface CandidateDetail {
  id: string;
  eventId: string;
  nom: string;
  prenom: string;
  email: string;
  telephone: string;
  disponibilite?: string;
  souhait?: string;
  motivation?: string;
  education: string;
  bio: string;
  cvUrl: string;
  githubUrl: string;
  responses?: Record<string, unknown>;
  /** Visible CSV columns, in file order. */
  answers: CandidateAnswer[];
  source?: { filename: string; row: number | null; batch: string | null } | null;
  competences: string[];
  projets: Array<{
    title: string;
    description: string;
    tags: string[];
    link?: string;
  }>;
  finalStatus: "en_attente" | "accepte" | "refuse" | null;
  evaluations: Array<{
    id: string;
    selectorName: string;
    selectorType: "RH" | "Technique";
    decision: "accepter" | "rejeter" | "en_attente" | null;
    comment: string;
    evaluatedAt: string;
    history?: Array<{ id: string; previousDecision: string | null; newDecision: string | null; previousComment: string | null; newComment: string | null; modifiedAt: string }>;
  }>;
}

export async function getCandidatesByEvent(
  eventId: string,
  candidateId?: string,
): Promise<CandidateDetail[]> {
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  const fields = await visibleFields(actor, eventId);
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { identityColumns: true } });
  const candidates = await prisma.candidate.findMany({
    where: { eventId, ...(candidateId ? { id: candidateId } : {}), ...candidateScope(actor) },
    orderBy: [{ csvRowNumber: "asc" }, { id: "asc" }],
    include: {
      importBatch: true,
      assignments: {
        where: actor.isSuperAdmin
          ? {}
          : { eventSelector: { userId: actor.id, isActive: true } },
        include: {
          evaluation: { include: { history: { orderBy: { modifiedAt: "desc" } } } },
          eventSelector: { include: { user: true } },
        },
      },
    },
  });
  return candidates.map((row) => {
    const c = filterCandidateFields(row, fields);
    const extra = (c.extraData ?? {}) as Record<string, unknown>;
    return {
      id: c.id,
      eventId: c.eventId,
      nom: c.nom ?? "",
      prenom: c.prenom ?? "",
      email: c.email ?? "",
      telephone: c.telephone ?? "",
      disponibilite: String(extra.disponibilite ?? ""),
      souhait: String(extra.souhait ?? ""),
      motivation: String(extra.motivation ?? ""),
      education: String(extra.education ?? extra.ecole ?? ""),
      bio: String(extra.bio ?? ""),
      cvUrl: String(extra.cvUrl ?? ""),
      githubUrl: String(extra.githubUrl ?? ""),
      competences: Array.isArray(extra.competences)
        ? extra.competences.map(String)
        : [],
      projets: normalizeProjects(extra.projets),
      responses: extra,
      answers: [
        // Older imports kept e-mail and phone only in their own columns, not among the CSV answers.
        ...(!event?.identityColumns && c.email ? [{ column: "Email", value: c.email }] : []),
        ...(!event?.identityColumns && c.telephone ? [{ column: "Téléphone", value: c.telephone }] : []),
        ...candidateAnswers(extra, c.importBatch?.columns),
      ],
      source: actor.isSuperAdmin && c.importBatch ? { filename: c.importBatch.filename, row: c.sourceRowNumber, batch: c.importId } : null,
      finalStatus: c.finalStatus,
      evaluations: c.assignments
        .filter((a) => a.evaluation)
        .map((a) => ({
          id: a.evaluation!.id,
          selectorName:
            a.eventSelector.user.fullName ?? a.eventSelector.user.email,
          selectorType: a.eventSelector.selectorType,
          decision: a.evaluation!.decision,
          comment: a.evaluation!.comment ?? "",
          evaluatedAt: a.evaluation!.evaluatedAt?.toISOString() ?? "",
          history: a.evaluation!.history.map((h) => ({ id: h.id, previousDecision: h.previousDecision, newDecision: h.newDecision, previousComment: h.previousComment, newComment: h.newComment, modifiedAt: h.modifiedAt.toISOString() })),
        })),
    };
  });
}

export async function submitCandidateEvaluation(data: {
  candidateId: string;
  decision: "accepter" | "rejeter" | "en_attente";
  comment: string;
  leaseToken?: string;
}) {
  const actor = await getActor();
  if (actor.isSuperAdmin)
    throw new HttpError(
      403,
      "Les administrateurs prennent la décision finale et ne soumettent pas d’évaluation de sélection.",
    );
  return prisma.$transaction(async (tx) => {
    const candidate = await tx.candidate.findUnique({
      where: { id: data.candidateId },
    });
    if (!candidate) throw new HttpError(404, "Candidat introuvable.");
    await lockEvent(tx, candidate.eventId);
    const assignment = await tx.assignment.findFirst({
      where: {
        candidateId: candidate.id,
        eventSelector: {
          eventId: candidate.eventId,
          userId: actor.id,
          isActive: true,
        },
      },
      include: { evaluation: true, eventSelector: true },
    });
    if (!assignment)
      throw new HttpError(403, "Cette candidature ne vous est pas attribuée.");
    const previous = assignment.evaluation;
    if (!previous?.decision && (!data.leaseToken || data.leaseToken !== assignment.leaseToken || !assignment.leaseExpiresAt || assignment.leaseExpiresAt <= new Date()))
      throw new HttpError(409, "Réservation expirée. Reprenez une candidature dans la file.");
    if (data.leaseToken && data.leaseToken !== assignment.leaseToken)
      throw new HttpError(409, "Cette réservation n’est plus valide.");
    if (previous?.decision === data.decision && (previous.comment ?? "") === data.comment)
      return { success: true, evaluation: previous };
    if (!previous?.decision) {
      const event = await tx.event.findUniqueOrThrow({ where: { id: candidate.eventId } });
      const required = assignment.eventSelector.selectorType === "RH" ? event.nbEvalRh : event.nbEvalTechnique;
      const completed = await tx.evaluation.count({ where: { decision: { not: null }, assignment: {
        candidateId: candidate.id, eventSelector: { selectorType: assignment.eventSelector.selectorType },
      } } });
      if (completed >= required) throw new HttpError(409, "Cette candidature a déjà toutes les évaluations requises.");
    }
    const now = new Date();
    const evaluation = await tx.evaluation.upsert({
      where: { assignmentId: assignment.id },
      create: {
        assignmentId: assignment.id,
        decision: data.decision,
        comment: data.comment,
        evaluatedAt: now,
        updatedAt: now,
      },
      update: {
        decision: data.decision,
        comment: data.comment,
        evaluatedAt: now,
        updatedAt: now,
      },
    });
    await tx.assignment.update({ where: { id: assignment.id }, data: { leaseExpiresAt: null } });
    await tx.evaluationHistory.create({
      data: {
        evaluationId: evaluation.id,
        previousDecision: previous?.decision,
        newDecision: data.decision,
        previousComment: previous?.comment,
        newComment: data.comment,
        modifiedBy: actor.id,
      },
    });
    await tx.log.create({
      data: {
        userId: actor.id,
        action: "SUBMIT_EVALUATION",
        entityType: "Evaluation",
        entityId: evaluation.id,
        details: { candidateId: candidate.id, decision: data.decision },
      },
    });
    return { success: true, evaluation };
  });
}
