import { isUuid } from "@/lib/uuid";
import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, HttpError } from "@/lib/auth";
import { getCandidates, type CandidateStatusFilter } from "@/lib/candidates";
export const GET = withApiAuth(
  async (
    request: NextRequest,
    context: RouteContext<"/api/events/[id]/candidates-paginated">,
  ) => {
    const eventId = (await context.params).id;
    const params = request.nextUrl.searchParams;
    const status = params.get("status") ?? "pending";
    if (!["all", "none", "pending", "accepted", "refused"].includes(status))
      throw new HttpError(400, "Statut invalide.");
    const cursor = params.has("cursor") ? params.get("cursor")! : null;
    if (cursor !== null && (!isUuid(cursor)))
      throw new HttpError(400, "Curseur invalide.");
    return NextResponse.json(
      await getCandidates({
        eventId,
        status: status as CandidateStatusFilter,
        search: params.get("search") ?? undefined,
        cursor,
      }),
    );
  },
);
