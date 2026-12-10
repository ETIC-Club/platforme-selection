import { isUuid } from "@/lib/uuid";
import { deactivateUser } from "@/lib/users";
import { NextRequest, NextResponse } from "next/server";
import { Prisma, SelectorType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActor, withApiAuth, HttpError, lockEvent } from "@/lib/auth";
import { distributeAssignments } from "@/lib/assignments";

function roleFields(role: unknown): {
  isSuperAdmin: boolean;
  selectorType: SelectorType | null;
} {
  if (role === "Admin") return { isSuperAdmin: true, selectorType: null };
  if (role === "Sélecteur RH" || role === "Selector RH")
    return { isSuperAdmin: false, selectorType: "RH" };
  if (["Sélecteur Dev", "Selector Technique", "DEV"].includes(String(role)))
    return { isSuperAdmin: false, selectorType: "Technique" };
  throw new HttpError(400, "Rôle invalide.");
}
function normalizeEmail(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    throw new HttpError(400, "Adresse email invalide.");
  return value.trim().toLowerCase();
}
async function assignEvent(
  tx: Prisma.TransactionClient,
  userId: string,
  type: SelectorType | null,
  event: unknown,
  actorId: string,
) {
  if (!type || typeof event !== "string" || !event.trim()) return;
  const events = await tx.event.findMany({
    where: { name: event.trim() },
    take: 2,
  });
  if (events.length !== 1)
    throw new HttpError(
      events.length ? 409 : 404,
      "Sélectionnez un événement au nom unique.",
    );
  const eventId = events[0].id;
  await lockEvent(tx, eventId);
  // A membership belongs permanently to its original event and evaluation track.
  await tx.eventSelector.updateMany({
    where: { userId, eventId, selectorType: { not: type } },
    data: { isActive: false },
  });
  await tx.eventSelector.upsert({
    where: {
      eventId_userId_selectorType: { eventId, userId, selectorType: type },
    },
    create: { eventId, userId, selectorType: type, addedBy: actorId },
    update: { isActive: true },
  });
  await distributeAssignments(tx, eventId, actorId);
}

export const GET = withApiAuth(async (request: NextRequest) => {
  const search = request.nextUrl.searchParams.get("search")?.trim();
  const type = request.nextUrl.searchParams.get("type")?.toLowerCase();
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: "insensitive" } },
              { fullName: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      eventSelectors: {
        where: { isActive: true },
        include: { _count: { select: { assignments: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  const formatted = users.map((user) => {
    const selectorType =
      user.selectorType ?? user.eventSelectors[0]?.selectorType;
    return {
      id: user.id,
      name: user.fullName ?? "",
      email: user.email,
      joined: user.createdAt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      events: user.isSuperAdmin ? 0 : user.eventSelectors.length,
      candidates: user.isSuperAdmin
        ? 0
        : user.eventSelectors.reduce((sum, s) => sum + s._count.assignments, 0),
      role: user.isSuperAdmin
        ? "Admin"
        : selectorType === "RH"
          ? "Sélecteur RH"
          : "Sélecteur Dev",
      roleType: user.isSuperAdmin
        ? "admin"
        : selectorType === "RH"
          ? "selector_rh"
          : "selector_dev",
    };
  });
  return NextResponse.json(
    formatted.filter(
      (u) =>
        !type ||
        ["all", "tous"].includes(type) ||
        (type === "rh"
          ? u.roleType === "selector_rh"
          : ["dev", "technique"].includes(type)
            ? u.roleType === "selector_dev"
            : u.roleType === type),
    ),
  );
});
export const POST = withApiAuth(async (request: NextRequest) => {
  const body = await request.json();
  const actor = await getActor();
  if (
    typeof body.firstName !== "string" ||
    !body.firstName.trim() ||
    typeof body.lastName !== "string" ||
    !body.lastName.trim()
  )
    throw new HttpError(400, "Nom et prénom requis.");
  const email = normalizeEmail(body.email);
  const roles = roleFields(body.role);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        fullName: `${body.firstName.trim()} ${body.lastName.trim()}`,
        ...roles,
      },
    });
    await assignEvent(tx, created.id, roles.selectorType, body.event, actor.id);
    await tx.log.create({
      data: {
        userId: actor.id,
        action: "CREATE_USER",
        entityType: "User",
        entityId: created.id,
      },
    });
    return created;
  });
  return NextResponse.json(
    { id: user.id, message: "User created successfully." },
    { status: 201 },
  );
});
export const PATCH = withApiAuth(async (request: NextRequest) => {
  const body = await request.json();
  const actor = await getActor();
  const id = body.id;
  if (!isUuid(id))
    throw new HttpError(400, "Identifiant invalide.");
  const updates: Prisma.UserUpdateInput = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim())
      throw new HttpError(400, "Nom requis.");
    updates.fullName = body.name.trim();
  }
  if (body.email !== undefined) updates.email = normalizeEmail(body.email);
  const roles = body.role !== undefined ? roleFields(body.role) : null;
  if (roles) Object.assign(updates, roles);
  const user = await prisma.$transaction(async (tx) => {
    // Serialize account administration to protect the last active administrator.
    await tx.$queryRaw`SELECT id FROM users ORDER BY id FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id } });
    if (!current || !current.isActive)
      throw new HttpError(404, "Utilisateur introuvable.");
    if (
      current.isSuperAdmin &&
      roles &&
      !roles.isSuperAdmin &&
      (await tx.user.count({
        where: { isSuperAdmin: true, isActive: true },
      })) <= 1
    )
      throw new HttpError(409, "Conservez au moins un administrateur actif.");
    if (roles) {
      const memberships = await tx.eventSelector.findMany({
        where: { userId: id, isActive: true },
        orderBy: { eventId: "asc" },
      });
      for (const eventId of [...new Set(memberships.map((s) => s.eventId))])
        await lockEvent(tx, eventId, false);
      await tx.eventSelector.updateMany({
        where: {
          userId: id,
          ...(roles.selectorType
            ? { selectorType: { not: roles.selectorType } }
            : {}),
        },
        data: { isActive: false },
      });
      await assignEvent(tx, id, roles.selectorType, body.event, actor.id);
    }
    const updated = await tx.user.update({ where: { id }, data: updates });
    await tx.log.create({
      data: {
        userId: actor.id,
        action: "UPDATE_USER",
        entityType: "User",
        entityId: id,
      },
    });
    return updated;
  });
  return NextResponse.json({
    id: user.id,
    name: user.fullName ?? "",
    email: user.email,
  });
});

export const DELETE = withApiAuth(async (request: NextRequest) =>
  deactivateUser(request.nextUrl.searchParams.get("id") ?? ""),
);
