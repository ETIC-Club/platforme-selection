import { NextRequest, NextResponse } from "next/server";
import { withApiAuth } from "@/lib/auth";
import { getRanking } from "@/lib/ranking";

export const GET = withApiAuth(async (_request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  return NextResponse.json(await getRanking((await context.params).id), { headers: { "Cache-Control": "no-store" } });
});
