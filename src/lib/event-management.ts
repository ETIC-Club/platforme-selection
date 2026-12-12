import { prisma } from "./prisma";
import { HttpError } from "./auth";
import { eventCoverage } from "./assignments";
import { DENY_ALL, IDENTITY_KEYS, orderedColumns } from "./field-policy";
import { categoricalColumns, parseTrackQuotas, trackValueOf } from "./tracks";

export async function eventManagement(eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, include: {
    fieldVisibility: true,
    selectors: { where: { isActive: true, user: { isActive: true, isSuperAdmin: false } }, include: { user: { select: { id: true, fullName: true, email: true } } } },
    candidates: { include: { importBatch: true, assignments: { include: { evaluation: true, eventSelector: { include: { user: { select: { isActive: true, isSuperAdmin: true } } } } } } } },
    exports: { orderBy: { exportedAt: "desc" }, take: 20 },
  } });
  if (!event) throw new HttpError(404, "Événement introuvable.");
  const batches = await prisma.importBatch.findMany({ where: { eventId }, orderBy: { importedAt: "asc" }, select: { columns: true } });
  const extraKeys = new Set<string>();
  let required = 0, completed = 0, fullyEvaluated = 0, assigned = 0, missingRh = 0, missingTechnique = 0;
  let rhCompleted = 0, techCompleted = 0;
  const coverage = event.candidates.map((candidate) => {
    Object.keys((candidate.extraData ?? {}) as object).forEach((key) => extraKeys.add(key));
    const active = candidate.assignments.filter((a) => a.evaluation?.decision || (a.leaseExpiresAt && a.leaseExpiresAt > new Date() && a.eventSelector.isActive && a.eventSelector.user.isActive && !a.eventSelector.user.isSuperAdmin));
    const rh = active.filter((a) => a.eventSelector.selectorType === "RH");
    const tech = active.filter((a) => a.eventSelector.selectorType === "Technique");
    const rhDone = Math.min(event.nbEvalRh, rh.filter((a) => a.evaluation?.decision).length);
    const techDone = Math.min(event.nbEvalTechnique, tech.filter((a) => a.evaluation?.decision).length);
    required += event.nbEvalRh + event.nbEvalTechnique;
    completed += rhDone + techDone;
    rhCompleted += rhDone; techCompleted += techDone;
    if (rhDone === event.nbEvalRh && techDone === event.nbEvalTechnique) fullyEvaluated++;
    if (active.length) assigned++;
    missingRh += Math.max(0, event.nbEvalRh - rh.length); missingTechnique += Math.max(0, event.nbEvalTechnique - tech.length);
    return { id: candidate.id, name: [candidate.prenom, candidate.nom].filter(Boolean).join(" "), finalStatus: candidate.finalStatus,
      rhAssigned: rh.length, techniqueAssigned: tech.length, rhCompleted: rhDone, techniqueCompleted: techDone,
      rhRequired: event.nbEvalRh, techniqueRequired: event.nbEvalTechnique,
      source: candidate.importBatch ? { filename: candidate.importBatch.filename, row: candidate.sourceRowNumber, batch: candidate.importId } : null };
  });
  const potential = await prisma.$transaction((tx) => eventCoverage(tx, eventId));
  missingRh = potential.missingRh; missingTechnique = potential.missingTechnique;
  const permissions = Object.fromEntries((["RH", "Technique"] as const).map((type) => {
    const rows = event.fieldVisibility.filter((row) => row.selectorType === type);
    return [type, rows.map((row) => row.fieldName).filter((field) => field !== DENY_ALL)];
  }));
  // The CSV headers, in file order, are the only configurable fields.
  // Imports made before CSV headers were kept verbatim granted the identity keys by name.
  const legacy = !event.identityColumns && event.candidates.length ? [[...IDENTITY_KEYS]] : [];
  const fields = orderedColumns([...legacy, ...batches.map((batch) => batch.columns)], extraKeys);
  const trackQuotas = parseTrackQuotas(event.trackQuotas);
  const trackColumns = categoricalColumns(fields, event.candidates.map((candidate) => candidate.extraData));
  const tracks = event.trackField
    ? [...new Set([...Object.keys(trackQuotas), ...(trackColumns.find((c) => c.column === event.trackField)?.values.map((v) => v.value) ?? [])])].map((value) => {
        const members = event.candidates.filter((candidate) => trackValueOf(candidate.extraData, event.trackField) === value);
        return { value, quota: trackQuotas[value] ?? null, candidates: members.length, accepted: members.filter((c) => c.finalStatus === "accepte").length };
      })
    : [];
  return {
    event: { id: event.id, name: event.name, description: event.description, quotaParticipants: event.quotaParticipants, googleSheetUrl: event.googleSheetUrl, nbEvalRh: event.nbEvalRh, nbEvalTechnique: event.nbEvalTechnique, status: event.status, archivedAt: event.archivedAt, trackField: event.trackField, trackQuotas },
    permissions, fields, trackColumns, tracks,
    metrics: { candidates: coverage.length, assigned, unassigned: coverage.length - assigned, required, completed, remaining: required - completed, fullyEvaluated, missingRh, missingTechnique,
      accepted: coverage.filter((c) => c.finalStatus === "accepte").length, rejected: coverage.filter((c) => c.finalStatus === "refuse").length,
      pending: coverage.filter((c) => !c.finalStatus || c.finalStatus === "en_attente").length, rhCompleted, techCompleted,
      rhRequired: coverage.length * event.nbEvalRh, techRequired: coverage.length * event.nbEvalTechnique },
    coverage, selectors: event.selectors.map((selector) => {
      const assignments = event.candidates.flatMap((candidate) => candidate.assignments).filter((assignment) => assignment.eventSelectorId === selector.id);
      return { ...selector, assignedCount: assignments.filter((a) => a.evaluation?.decision || a.leaseExpiresAt && a.leaseExpiresAt > new Date()).length, reviewedCount: assignments.filter((assignment) => assignment.evaluation?.decision).length };
    }), exports: event.exports,
  };
}
