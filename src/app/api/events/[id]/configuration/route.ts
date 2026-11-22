import { NextRequest, NextResponse } from "next/server";
import { getActor, requireAdmin, withApiAuth } from "@/lib/auth";
import { eventManagement } from "@/lib/event-management";
export const GET = withApiAuth(async (_request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  requireAdmin(await getActor());
  return NextResponse.json(await eventManagement(Number((await context.params).id)));
});
