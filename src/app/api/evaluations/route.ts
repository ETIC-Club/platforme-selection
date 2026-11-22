import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, HttpError } from "@/lib/auth";
import { submitCandidateEvaluation } from "@/services/candidateService";

export const POST = withApiAuth(async (request: NextRequest) => {
  const body = await request.json();
  if (
    !Number.isSafeInteger(body.candidateId) ||
    body.candidateId <= 0 ||
    !["accepter", "rejeter", "en_attente"].includes(body.decision)
  )
    throw new HttpError(400, "Candidat ou décision invalide.");
  if (body.comment !== undefined && typeof body.comment !== "string")
    throw new HttpError(400, "Commentaire invalide.");
  if ((body.comment?.length ?? 0) > 10000)
    throw new HttpError(400, "Commentaire trop long.");
  return NextResponse.json(
    await submitCandidateEvaluation({
      candidateId: body.candidateId,
      decision: body.decision,
      comment: body.comment?.trim() ?? "",
    }),
  );
});
