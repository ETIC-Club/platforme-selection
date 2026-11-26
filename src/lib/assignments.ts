import { Prisma } from "@prisma/client";
import { measureCoverage, planAssignments } from "./assignment-plan";

async function loadState(tx: Prisma.TransactionClient, eventId: number) {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  const candidates = await tx.candidate.findMany({
    where: { eventId },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const selectors = await tx.eventSelector.findMany({
    where: {
      eventId,
      isActive: true,
      user: { isActive: true, isSuperAdmin: false },
    },
    include: {
      assignments: { include: { evaluation: { select: { id: true } } }, orderBy: { id: "asc" } },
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
        capacity: s.targetCandidates,
        assignments: s.assignments.map((a) => ({ id: a.id, candidateId: a.candidateId, locked: Boolean(a.evaluation) })),
      })),
    },
  };
}

/** Current evaluator coverage of an event, without changing anything. */
export async function eventCoverage(tx: Prisma.TransactionClient, eventId: number) {
  const state = await loadState(tx, eventId);
  return { ...measureCoverage(state.input), selectionStarted: state.selectionStarted };
}

// Call under lockEvent() so adding selectors, imports, evaluations and closure cannot race.
export async function distributeAssignments(
  tx: Prisma.TransactionClient,
  eventId: number,
  assignedBy: number,
) {
  const { input, selectionStarted } = await loadState(tx, eventId);
  const plan = planAssignments({ ...input, rebalance: !selectionStarted });
  const logs: Prisma.LogCreateManyInput[] = [];

  if (plan.remove.length) {
    // The `evaluation: null` condition guarantees evaluated work is never deleted.
    await tx.assignment.deleteMany({
      where: { id: { in: plan.remove.map((r) => r.assignmentId) }, evaluation: { is: null } },
    });
    for (const { assignmentId, candidateId, selectorId, type } of plan.remove)
      logs.push({ userId: assignedBy, action: "UNASSIGN_CANDIDATE", entityType: "Assignment", entityId: assignmentId,
        details: { eventId, candidateId, selectorId, selectorType: type } });
  }
  for (let i = 0; i < plan.create.length; i += 1000) {
    const batch = plan.create.slice(i, i + 1000);
    const created = await tx.assignment.createManyAndReturn({
      data: batch.map((c) => ({ candidateId: c.candidateId, eventSelectorId: c.selectorId, assignedBy })),
    });
    const types = new Map(batch.map((c) => [c.selectorId, c.type]));
    for (const a of created)
      logs.push({ userId: assignedBy, action: "ASSIGN_CANDIDATE", entityType: "Assignment", entityId: a.id,
        details: { eventId, candidateId: a.candidateId, selectorId: a.eventSelectorId, selectorType: types.get(a.eventSelectorId) } });
  }
  if (logs.length) await tx.log.createMany({ data: logs });

  return { ...plan.coverage, created: plan.create.length, removed: plan.remove.length, selectionStarted };
}
