import { isUuid } from "@/lib/uuid";
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { SESSION_COOKIE, verifySession } from "./session";
import { DENY_ALL, withIdentityFields } from "./field-policy";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Actor = Prisma.UserGetPayload<{
  include: { eventSelectors: true };
}>;
const actors = new AsyncLocalStorage<Actor>();
export const DEV_ACTOR_COOKIE = "etic_dev_actor";
export function isDevAuthEnabled() {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "true";
}

export async function getActor(request?: Request): Promise<Actor> {
  const current = actors.getStore();
  if (current) return current;
  const cookieValue = async (name: string) => request
    ? request.headers
        .get("cookie")
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name}=`))
        ?.slice(name.length + 1)
    : (await cookies()).get(name)?.value;
  if (isDevAuthEnabled()) {
    const id = await cookieValue(DEV_ACTOR_COOKIE);
    if (isUuid(id)) {
      const selected = await prisma.user.findUnique({
        where: { id }, include: { eventSelectors: true },
      });
      if (!selected?.isActive) throw new HttpError(401, "Compte de développement indisponible.");
      return selected;
    }
  }
  const token = await cookieValue(SESSION_COOKIE);
  const session = token ? await verifySession(token) : null;
  if (!session) {
    const email = process.env.DEV_AUTH_EMAIL?.trim().toLowerCase();
    if (
      isDevAuthEnabled() &&
      email
    ) {
      const user = await prisma.user.findUnique({
        where: { email },
        include: { eventSelectors: true },
      });
      if (user?.isActive) return user;
    }
    throw new HttpError(401, "Veuillez vous connecter.");
  }
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: { eventSelectors: true },
  });
  if (!user || !user.isActive) throw new HttpError(401, "Session invalide.");
  return user;
}

export function requireAdmin(actor: Actor) {
  if (!actor.isSuperAdmin)
    throw new HttpError(403, "Accès administrateur requis.");
}

export function requireEventAccess(actor: Actor, eventId: string) {
  if (!isUuid(eventId))
    throw new HttpError(400, "Identifiant invalide.");
  if (
    !actor.isSuperAdmin &&
    !actor.eventSelectors.some((s) => s.eventId === eventId && s.isActive)
  ) {
    throw new HttpError(403, "Vous ne participez pas à cet événement.");
  }
}

export function candidateScope(actor: Actor): Prisma.CandidateWhereInput {
  return actor.isSuperAdmin
    ? {}
    : {
        assignments: {
          some: { eventSelector: { userId: actor.id, isActive: true }, OR: [
            { evaluation: { is: { decision: { not: null } } } },
            { leaseExpiresAt: { gt: new Date() } },
          ] },
        },
      };
}

// Serialize all changes to an event, including import row allocation and closure.
export async function lockEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  open = true,
) {
  const rows = await tx.$queryRaw<
    Array<{ id: string; status: string; archived_at: Date | null }>
  >`SELECT id, status::text, archived_at FROM events WHERE id = ${eventId} FOR UPDATE`;
  if (!rows[0]) throw new HttpError(404, "Événement introuvable.");
  if (open && (rows[0].status !== "en_cours" || rows[0].archived_at))
    throw new HttpError(409, "Cet événement est clôturé.");
}

export async function visibleFields(
  actor: Actor,
  eventId: string,
): Promise<Set<string> | null> {
  if (actor.isSuperAdmin) return null;
  const types = actor.eventSelectors
    .filter((s) => s.eventId === eventId && s.isActive)
    .map((s) => s.selectorType);
  const [rows, event] = await Promise.all([
    prisma.eventFieldVisibility.findMany({ where: { eventId, selectorType: { in: types } } }),
    prisma.event.findUnique({ where: { id: eventId }, select: { identityColumns: true } }),
  ]);
  // Nothing is shared until an administrator picks columns from the imported CSV.
  const granted = rows.map((row) => row.fieldName).filter((name) => name !== DENY_ALL);
  return withIdentityFields(granted, event?.identityColumns);
}

export function filterCandidateFields<
  T extends {
    email: string | null;
    telephone: string | null;
    extraData: unknown;
    nom?: string | null;
    prenom?: string | null;
  },
>(candidate: T, fields: Set<string> | null): T {
  if (!fields) return candidate;
  const extra =
    candidate.extraData && typeof candidate.extraData === "object"
      ? candidate.extraData
      : {};
  return {
    ...candidate,
    nom: fields.has("nom") ? candidate.nom : null,
    prenom: fields.has("prenom") ? candidate.prenom : null,
    email: fields.has("email") ? candidate.email : null,
    telephone: fields.has("telephone") ? candidate.telephone : null,
    extraData: Object.fromEntries(
      Object.entries(extra).filter(([key]) => fields.has(key)),
    ),
  };
}

export function apiError(error: unknown) {
  if (error instanceof HttpError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  if (error instanceof SyntaxError)
    return NextResponse.json(
      { error: "Requête JSON invalide." },
      { status: 400 },
    );
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002")
      return NextResponse.json(
        { error: "Cette entrée existe déjà." },
        { status: 409 },
      );
    if (error.code === "P2025")
      return NextResponse.json(
        { error: "Entrée introuvable." },
        { status: 404 },
      );
  }
  console.error("API request failed:", error);
  return NextResponse.json(
    { error: "Erreur interne du serveur." },
    { status: 500 },
  );
}

export function withApiAuth<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      const request = args[0] as Request;
      const actor = await getActor(request);
      const path = new URL(request.url).pathname;
      const writing = !["GET", "HEAD"].includes(request.method);
      if (writing) {
        if (request.headers.get("content-type")?.includes("application/json")) {
          const body = await request.clone().json();
          if (!body || typeof body !== "object" || Array.isArray(body))
            throw new HttpError(400, "Objet JSON requis.");
        }
        const origin = request.headers.get("origin");
        if (origin && origin !== new URL(request.url).origin)
          throw new HttpError(403, "Origine non autorisée.");
      }
      if (
        path.startsWith("/api/users") ||
        path === "/api/logs" ||
        path === "/api/history" ||
        path.startsWith("/api/selectors") ||
        (writing &&
          !["/api/evaluations", "/api/event-comments"].includes(path) &&
          !/^\/api\/events\/[0-9a-f-]+\/queue$/.test(path)) ||
        /\/selectors(?:\/|$)/.test(path)
      )
        requireAdmin(actor);
      const match = path.match(/^\/api\/events\/([^/]+)(?:\/|$)/);
      if (match) requireEventAccess(actor, match[1]);
      return await actors.run(actor, () => handler(...args));
    } catch (error) {
      return apiError(error);
    }
  };
}
