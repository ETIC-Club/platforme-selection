import { Prisma } from "@prisma/client";
import { planAssignments } from "./assignment-plan";
import { expireReservations } from "./selection-queue";

async function loadState(tx: Prisma.TransactionClient, eventId: string) {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  const candidates = await tx.candidate.findMany({
    where: { eventId },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const selectors = await tx.eventSelector.findMany({
    where: { eventId },
    include: {
      user: { select: { isActive: true, isSuperAdmin: true } },
      assignments: { where: { OR: [{ evaluation: { is: { decision: { not: null } } } },
        { leaseExpiresAt: { gt: new Date() }, eventSelector: { isActive: true, user: { isActive: true, isSuperAdmin: false } } }] },
        include: { evaluation: { select: { id: true, decision: true } } }, orderBy: { id: "asc" } },
    },
    orderBy: { id: "asc" },
  });
  // Includes evaluations by selectors who have since been removed.
  const selectionStarted =
    (await tx.evaluation.count({ where: { assignment: { candidate: { eventId } } } })) > 0;
  return {
    selectionStarted,
    input: {
      candidateIds: candidates.map((c) => c.id),
      required: { RH: event.nbEvalRh, Technique: event.nbEvalTechnique },
      selectors: selectors.map((s) => ({
        id: s.id,
        type: s.selectorType,
        capacity: s.isActive && s.user.isActive && !s.user.isSuperAdmin
          ? s.targetCandidates
          : s.assignments.filter((a) => a.evaluation?.decision).length,
        assignments: s.assignments.map((a) => ({ id: a.id, candidateId: a.candidateId, locked: Boolean(a.evaluation?.decision) })),
      })),
    },
  };
}

/** Potential coverage of the shared queue, including completed reviews. */
export async function eventCoverage(tx: Prisma.TransactionClient, eventId: string) {
  const state = await loadState(tx, eventId);
  return { ...planAssignments({ ...state.input, rebalance: true }).coverage, selectionStarted: state.selectionStarted };
}

// Compatibility for import/configuration callers: validate available capacity,
// but never preassign work. Only the queue claim endpoint creates reservations.
export async function distributeAssignments(tx: Prisma.TransactionClient, eventId: string, _assignedBy: string) {
  void _assignedBy;
  await expireReservations(tx, eventId);
  return { ...await eventCoverage(tx, eventId), created: 0, removed: 0 };
}
