import { NextRequest, NextResponse } from "next/server";
import { getActor, lockEvent, withApiAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distributeAssignments } from "@/lib/assignments";
export const POST = withApiAuth(async (_request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  const id = Number((await context.params).id);
  const actor = await getActor();
  const coverage = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, id);
    return distributeAssignments(tx, id, actor.id);
  }, { timeout: 120000 });
  return NextResponse.json({ coverage });
});
