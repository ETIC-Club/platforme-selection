import { isUuid } from "@/lib/uuid";
import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, HttpError } from "@/lib/auth";
import { submitCandidateEvaluation } from "@/services/candidateService";

export const POST = withApiAuth(async (request: NextRequest) => {
  const body = await request.json();
  if (
    !isUuid(body.candidateId) ||
    !["accepter", "rejeter", "en_attente"].includes(body.decision)
  )
    throw new HttpError(400, "Candidat ou décision invalide.");
  if (body.comment !== undefined && typeof body.comment !== "string")
    throw new HttpError(400, "Commentaire invalide.");
  if ((body.comment?.length ?? 0) > 10000)
    throw new HttpError(400, "Commentaire trop long.");
  if (body.leaseToken !== undefined && (typeof body.leaseToken !== "string" || !body.leaseToken))
    throw new HttpError(400, "Réservation invalide.");
  return NextResponse.json(
    await submitCandidateEvaluation({
      candidateId: body.candidateId,
      leaseToken: body.leaseToken,
      decision: body.decision,
      comment: body.comment?.trim() ?? "",
    }),
  );
});
