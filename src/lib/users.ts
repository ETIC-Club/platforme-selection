import { isUuid } from "@/lib/uuid";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { getActor, HttpError, lockEvent } from "./auth";
export async function deactivateUser(id: string) {
  const actor = await getActor();
  if (!isUuid(id))
    throw new HttpError(400, "Identifiant invalide.");
  if (id === actor.id)
    throw new HttpError(
      409,
      "Vous ne pouvez pas supprimer votre propre compte.",
    );
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users ORDER BY id FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || !user.isActive)
      throw new HttpError(404, "Utilisateur introuvable.");
    if (
      user.isSuperAdmin &&
      (await tx.user.count({
        where: { isSuperAdmin: true, isActive: true },
      })) <= 1
    )
      throw new HttpError(409, "Conservez au moins un administrateur actif.");
    const selectors = await tx.eventSelector.findMany({
      where: { userId: id },
      orderBy: { eventId: "asc" },
    });
    for (const eid of [...new Set(selectors.map((s) => s.eventId))])
      await lockEvent(tx, eid, false);
    await tx.eventSelector.updateMany({
      where: { userId: id },
      data: { isActive: false },
    });
    await tx.user.update({ where: { id }, data: { isActive: false } });
    await tx.log.create({
      data: {
        userId: actor.id,
        action: "DEACTIVATE_USER",
        entityType: "User",
        entityId: id,
      },
    });
  });
  return NextResponse.json({
    id,
    message: "Utilisateur désactivé. Son historique est conservé.",
  });
}
