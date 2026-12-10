import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { getActor, HttpError, lockEvent, requireEventAccess } from "./auth";
import { prisma } from "./prisma";

export const LEASE_MS = 5 * 60 * 1000;

// All callers hold the event row lock: claim, submission, configuration and closure
// therefore observe the same completed + reserved slot count.
export async function expireReservations(tx: Prisma.TransactionClient, eventId: string, now = new Date()) {
  await tx.assignment.deleteMany({ where: {
    candidate: { eventId },
    OR: [{ evaluation: { is: null } }, { evaluation: { is: { decision: null } } }],
    AND: [{ OR: [
      { leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } },
      { eventSelector: { isActive: false } },
      { eventSelector: { user: { isActive: false } } },
      { eventSelector: { user: { isSuperAdmin: true } } },
    ] }],
  } });
  // Configuration can lower a requirement while reviews are in progress.
  // Keep completed decisions, then retain only the reservations that still fit.
  await tx.$executeRaw`
    WITH pending AS (
      SELECT a.id, a.candidate_id, s.selector_type,
        ROW_NUMBER() OVER (PARTITION BY a.candidate_id, s.selector_type ORDER BY a.assigned_at, a.id) AS position,
        CASE WHEN s.selector_type = 'RH' THEN ev.nb_eval_rh ELSE ev.nb_eval_technique END AS required
      FROM assignments a JOIN candidates c ON c.id = a.candidate_id
      JOIN events ev ON ev.id = c.event_id JOIN event_selectors s ON s.id = a.event_selector_id
      LEFT JOIN evaluations e ON e.assignment_id = a.id
      WHERE c.event_id = ${eventId} AND e.decision IS NULL
    )
    DELETE FROM assignments a USING pending p
    WHERE a.id = p.id AND p.position > GREATEST(0, p.required - (
      SELECT COUNT(*) FROM assignments done JOIN event_selectors s ON s.id = done.event_selector_id
      JOIN evaluations e ON e.assignment_id = done.id
      WHERE done.candidate_id = p.candidate_id AND s.selector_type = p.selector_type AND e.decision IS NOT NULL
    ))`;
}

export async function claimNextCandidate(eventId: string) {
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  if (actor.isSuperAdmin) throw new HttpError(403, "La file est réservée aux sélecteurs.");
  return prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId, false);
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
    const selector = await tx.eventSelector.findFirst({ where: {
      eventId, userId: actor.id, isActive: true, user: { isActive: true, isSuperAdmin: false },
    } });
    if (!selector) throw new HttpError(403, "Participation inactive.");
    if (event.status !== "en_cours" || event.archivedAt)
      return { candidateId: null, leaseToken: null, leaseExpiresAt: null, eventStatus: "termine", reason: "closed" };
    const now = new Date();
    await expireReservations(tx, eventId, now);
    const existing = await tx.assignment.findFirst({ where: {
      eventSelectorId: selector.id, leaseExpiresAt: { gt: now },
      OR: [{ evaluation: { is: null } }, { evaluation: { is: { decision: null } } }],
    }, orderBy: [{ assignedAt: "asc" }, { id: "asc" }] });
    if (existing) return { candidateId: existing.candidateId, leaseToken: existing.leaseToken, leaseExpiresAt: existing.leaseExpiresAt, eventStatus: event.status, reason: null };
    const completed = await tx.evaluation.count({ where: { assignment: { eventSelectorId: selector.id }, decision: { not: null } } });
    if (selector.targetCandidates !== null && completed >= selector.targetCandidates)
      return { candidateId: null, leaseToken: null, leaseExpiresAt: null, eventStatus: event.status, reason: "capacity" };
    const required = selector.selectorType === "RH" ? event.nbEvalRh : event.nbEvalTechnique;
    // Completed decisions count even when their author has subsequently left.
    // en_attente is non-null, so it consumes a completed evaluation slot too.
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT c.id FROM candidates c WHERE c.event_id = ${eventId}
        AND NOT EXISTS (
          SELECT 1 FROM assignments a JOIN event_selectors s ON s.id = a.event_selector_id
          JOIN evaluations e ON e.assignment_id = a.id
          WHERE a.candidate_id = c.id AND s.user_id = ${actor.id} AND e.decision IS NOT NULL
        )
        AND (SELECT COUNT(*) FROM assignments a
          JOIN event_selectors s ON s.id = a.event_selector_id
          JOIN users u ON u.id = s.user_id
          LEFT JOIN evaluations e ON e.assignment_id = a.id
          WHERE a.candidate_id = c.id AND s.selector_type = ${selector.selectorType}::"SelectorType"
            AND (e.decision IS NOT NULL OR (a.lease_expires_at > ${now} AND s.is_active AND u.is_active AND NOT u.is_super_admin))
        ) < ${required}
      ORDER BY c.csv_row_number ASC, c.id ASC LIMIT 1`;
    if (!rows[0]) return { candidateId: null, leaseToken: null, leaseExpiresAt: null, eventStatus: event.status, reason: "empty" };
    const leaseToken = randomUUID();
    const leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
    const assignment = await tx.assignment.create({ data: { candidateId: rows[0].id, eventSelectorId: selector.id, assignedBy: actor.id, leaseToken, leaseExpiresAt } });
    await tx.log.create({ data: { userId: actor.id, action: "CLAIM_CANDIDATE", entityType: "Assignment", entityId: assignment.id,
      details: { eventId, candidateId: rows[0].id, selectorType: selector.selectorType } } });
    return { candidateId: rows[0].id, leaseToken, leaseExpiresAt, eventStatus: event.status, reason: null };
  }, { maxWait: 10000, timeout: 15000 });
}

export async function updateReservation(eventId: string, candidateId: string, leaseToken: string, release: boolean) {
  const actor = await getActor();
  requireEventAccess(actor, eventId);
  if (actor.isSuperAdmin) throw new HttpError(403, "La file est réservée aux sélecteurs.");
  return prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const now = new Date();
    const reservation = await tx.assignment.findFirst({ where: {
      candidateId, candidate: { eventId }, leaseToken, leaseExpiresAt: { gt: now },
      eventSelector: { eventId, userId: actor.id, isActive: true, user: { isActive: true, isSuperAdmin: false } },
      OR: [{ evaluation: { is: null } }, { evaluation: { is: { decision: null } } }],
    } });
    if (!reservation) throw new HttpError(409, "Réservation expirée. Reprenez une candidature dans la file.");
    if (release) {
      await tx.assignment.delete({ where: { id: reservation.id } });
      return { released: true };
    }
    const leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
    await tx.assignment.update({ where: { id: reservation.id }, data: { leaseExpiresAt } });
    return { leaseExpiresAt };
  });
}
