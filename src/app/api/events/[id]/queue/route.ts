import { isUuid } from "@/lib/uuid";
import { NextRequest, NextResponse } from "next/server";
import { HttpError, withApiAuth } from "@/lib/auth";
import { claimNextCandidate, updateReservation } from "@/lib/selection-queue";
import { getCandidatesByEvent } from "@/services/candidateService";

type Context = { params: Promise<{ id: string }> };
export const POST = withApiAuth(async (_request: NextRequest, context: Context) => {
  const eventId = (await context.params).id;
  const claim = await claimNextCandidate(eventId);
  const candidates = claim.candidateId ? await getCandidatesByEvent(eventId, claim.candidateId) : [];
  return NextResponse.json({ ...claim, candidate: candidates.find((candidate) => candidate.id === claim.candidateId) ?? null }, { headers: { "Cache-Control": "no-store" } });
});
const mutate = (release: boolean) => withApiAuth(async (request: NextRequest, context: Context) => {
  const eventId = (await context.params).id;
  const body = await request.json();
  if (!isUuid(body.candidateId) || typeof body.leaseToken !== "string" || !body.leaseToken)
    throw new HttpError(400, "Réservation invalide.");
  return NextResponse.json(await updateReservation(eventId, body.candidateId, body.leaseToken, release));
});
export const PATCH = mutate(false);
export const DELETE = mutate(true);
