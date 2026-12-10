import { getActor } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export interface LogItem {
  id: string;
  action: string;
  actorName: string;
  actorRole: string;
  entityType: string;
  entityName: string;
  details: string;
  timestamp: string;
  badgeType: "create" | "assign" | "evaluate" | "auth" | "update";
}

export async function getSystemLogs(options: { cursor?: string; search?: string; pageSize?: number } = {}): Promise<LogItem[]> {
  const logs = await prisma.log.findMany({
    where: options.search ? { OR: [
      { action: { contains: options.search, mode: "insensitive" } },
      { entityType: { contains: options.search, mode: "insensitive" } },
      { user: { fullName: { contains: options.search, mode: "insensitive" } } },
    ] } : {},
    ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
    include: { user: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: options.pageSize ?? 50,
  });
  return logs.map((log) => ({
    id: log.id, action: log.action, actorName: log.user?.fullName || log.user?.email || "Système",
    actorRole: log.user?.isSuperAdmin ? "Super Admin" : "Sélecteur", entityType: log.entityType || "Général",
    entityName: `${log.entityType || "Entité"} #${log.entityId ?? ""}`,
    details: typeof log.details === "string" ? log.details : JSON.stringify(log.details ?? {}),
    timestamp: log.createdAt.toISOString(),
    badgeType: /LOGIN|LOGOUT/.test(log.action) ? "auth" : /ASSIGN/.test(log.action) ? "assign" : /EVALUATION/.test(log.action) ? "evaluate" : /CREATE|IMPORT/.test(log.action) ? "create" : "update",
  }));
}

export interface ActiveEventItem {
  id: string;
  name: string;
  category: string;
  dateSubtitle: string;
  requiredParticipants: number;
  selectedParticipants: number;
  deadlineDate: string;
  gradientIndex: number;
}

export async function getActiveEvents(): Promise<ActiveEventItem[]> {
  const actor = await getActor();
  if (prisma) {
    try {
      const events = await prisma.event.findMany({
        where: {
          status: "en_cours",
          archivedAt: null,
          ...(actor.isSuperAdmin
            ? {}
            : { selectors: { some: { userId: actor.id, isActive: true } } }),
        },
        include: {
          _count: {
            select: { candidates: { where: { finalStatus: "accepte" } } },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      if (events && events.length > 0) {
        return events.map((ev, idx) => {
          const selected = ev._count.candidates;
          const createdDate = new Date(ev.createdAt);
          const dateStr = createdDate.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
          });

          let category = "HACKATHON";
          const desc = (ev.description || "").toUpperCase();
          const name = ev.name.toUpperCase();
          if (desc.includes("FORMATION") || name.includes("FORMATION")) {
            category = "FORMATION";
          } else if (desc.includes("RECRUTEMENT") || name.includes("CAMP")) {
            category = "CAMP";
          } else if (desc.includes("HACKATHON") || name.includes("HACKATHON")) {
            category = "HACKATHON";
          } else {
            category = "ÉVÉNEMENT";
          }

          return {
            id: ev.id,
            name: ev.name,
            category,
            dateSubtitle: dateStr,
            requiredParticipants: ev.quotaParticipants ?? 0,
            selectedParticipants: selected,
            deadlineDate: dateStr,
            gradientIndex: idx % 3,
          };
        });
      }
    } catch (e) {
      throw e;
    }
  }

  return [];
}
