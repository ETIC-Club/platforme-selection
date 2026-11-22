import { Prisma } from "@prisma/client";

// Call under lockEvent() so adding selectors, imports, and closure cannot race.
export async function distributeAssignments(
  tx: Prisma.TransactionClient,
  eventId: number,
  assignedBy: number,
) {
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
    include: { assignments: true },
    orderBy: { id: "asc" },
  });
  const counts = new Map(selectors.map((s) => [s.id, s.assignments.length]));
  const logs: Prisma.LogCreateManyInput[] = [];
  for (const candidate of candidates) {
    for (const type of ["RH", "Technique"] as const) {
      const pool = selectors.filter((s) => s.selectorType === type);
      const existing = pool.filter((s) =>
        s.assignments.some((a) => a.candidateId === candidate.id),
      );
      const needed =
        (type === "RH" ? event.nbEvalRh : event.nbEvalTechnique) -
        existing.length;
      const available = pool
        .filter(
          (s) =>
            !s.assignments.some((a) => a.candidateId === candidate.id) &&
            (counts.get(s.id) ?? 0) < s.targetCandidates,
        )
        .sort(
          (a, b) =>
            (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0) || a.id - b.id,
        );
      for (const selector of available.slice(0, Math.max(0, needed))) {
        const assignment = await tx.assignment.create({
          data: {
            candidateId: candidate.id,
            eventSelectorId: selector.id,
            assignedBy,
          },
        });
        selector.assignments.push(assignment);
        logs.push({ userId: assignedBy, action: "ASSIGN_CANDIDATE", entityType: "Assignment", entityId: assignment.id,
          details: { eventId, candidateId: candidate.id, selectorId: selector.id, selectorType: type } });
        counts.set(selector.id, (counts.get(selector.id) ?? 0) + 1);
      }
    }
  }
  if (logs.length) await tx.log.createMany({ data: logs });
  let assignedCandidates = 0, fullyAssignedCandidates = 0, missingRh = 0, missingTechnique = 0;
  for (const candidate of candidates) {
    const rh = selectors.filter((s) => s.selectorType === "RH" && s.assignments.some((a) => a.candidateId === candidate.id)).length;
    const tech = selectors.filter((s) => s.selectorType === "Technique" && s.assignments.some((a) => a.candidateId === candidate.id)).length;
    if (rh + tech) assignedCandidates++;
    if (rh >= event.nbEvalRh && tech >= event.nbEvalTechnique) fullyAssignedCandidates++;
    missingRh += Math.max(0, event.nbEvalRh - rh);
    missingTechnique += Math.max(0, event.nbEvalTechnique - tech);
  }
  return { assignedCandidates, unassignedCandidates: candidates.length - assignedCandidates, fullyAssignedCandidates, missingRh, missingTechnique };
}
