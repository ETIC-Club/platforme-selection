import { isUuid } from "@/lib/uuid";
import { randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getActor, HttpError, lockEvent, withApiAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { spreadsheetIdFromUrl, writeSelectionTab } from "@/lib/google-sheets";

export const POST = withApiAuth(async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  const id = (await context.params).id;
  const actor = await getActor();
  const body = await request.json();
  if (body.exportId !== undefined && (!isUuid(body.exportId))) throw new HttpError(400, "Export invalide.");
  const prepared = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, id, false);
    const event = await tx.event.findUniqueOrThrow({ where: { id } });
    if (event.status !== "termine") throw new HttpError(409, "Clôturez l’événement avant l’export.");
    let record = body.exportId ? await tx.export.findFirst({ where: { id: body.exportId, eventId: id, destination: "sheets" } }) : null;
    if (body.exportId && !record) throw new HttpError(404, "Export introuvable.");
    const candidates = await tx.candidate.findMany({ where: { eventId: id, finalStatus: "accepte" }, orderBy: [{ csvRowNumber: "asc" }, { id: "asc" }] });
    if (!record) record = await tx.export.create({ data: { eventId: id, exportedBy: actor.id, nbCandidatesExported: candidates.length, destination: "sheets", status: "pending",
      spreadsheetId: spreadsheetIdFromUrl(event.googleSheetUrl), sheetId: randomInt(1, 2147483647),
      sheetTabName: `Selection ${id} ${new Date().toISOString().replace(/[:.]/g, "-")}` } });
    return { record, values: [["Nom", "Prénom", "Email", "Téléphone"], ...candidates.map((c) => [c.nom ?? "", c.prenom ?? "", c.email ?? "", c.telephone ?? ""])] };
  });
  const { record, values } = prepared;
  if (record.status !== "completed") {
    try {
      await writeSelectionTab({ spreadsheetId: record.spreadsheetId!, sheetId: record.sheetId!, title: record.sheetTabName!, values });
      await prisma.$transaction(async (tx) => {
        const changed = await tx.export.updateMany({ where: { id: record.id, status: { not: "completed" } }, data: { status: "completed", error: null } });
        if (changed.count) await tx.log.create({ data: { userId: actor.id, action: "EXPORT_SHEETS", entityType: "Export", entityId: record.id, details: { eventId: id, count: record.nbCandidatesExported, tab: record.sheetTabName } } });
      });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : "Google Sheets a refusé l’export. Vérifiez les identifiants, l’API activée et les droits de partage, puis réessayez.";
      await prisma.export.updateMany({ where: { id: record.id, status: { not: "completed" } }, data: { status: "failed", error: message } });
      throw new HttpError(error instanceof HttpError ? error.status : 502, message);
    }
  }
  return NextResponse.json({ exportId: record.id, sheetUrl: `https://docs.google.com/spreadsheets/d/${record.spreadsheetId}/edit#gid=${record.sheetId}`, tabName: record.sheetTabName });
});
