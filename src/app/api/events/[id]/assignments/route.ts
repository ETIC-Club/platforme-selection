import { NextRequest, NextResponse } from "next/server";
import { getActor, lockEvent, withApiAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distributeAssignments } from "@/lib/assignments";
export const POST = withApiAuth(async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  const id = Number((await context.params).id);
  const actor = await getActor();
  const body = await request.json().catch(() => ({}));
  const coverage = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, id);
    if (body.automaticCapacity === true) {
      await tx.eventSelector.updateMany({ where: { eventId: id, isActive: true }, data: { targetCandidates: null } });
      await tx.log.create({ data: { userId: actor.id, action: "RESET_CAPACITY", entityType: "Event", entityId: id } });
    }
    return distributeAssignments(tx, id, actor.id);
  }, { timeout: 120000 });
  return NextResponse.json({ coverage });
});
