import { isUuid } from "@/lib/uuid";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiAuth, getActor, lockEvent, HttpError } from "@/lib/auth";
import { parseCandidateCsv } from "@/lib/csv-import";
import { distributeAssignments } from "@/lib/assignments";
import { hasShortage, rejectShortage } from "@/lib/assignment-guard";
import { mergeIdentityColumns } from "@/lib/field-policy";

export const POST = withApiAuth(async (request: NextRequest) => {
  const actor = await getActor();
  const form = await request.formData();
  const eventId = String(form.get("eventId") ?? "");
  const file = form.get("file");
  if (!isUuid(eventId))
    throw new HttpError(400, "eventId invalide.");
  if (!(file instanceof File) || !file.size)
    throw new HttpError(400, "Fichier CSV requis.");
  if (file.size > 5 * 1024 * 1024)
    throw new HttpError(413, "Le fichier dépasse 5 Mo.");
  const parsed = parseCandidateCsv(await file.text());
  const result = await prisma.$transaction(
    async (tx) => {
      await lockEvent(tx, eventId);
      const existing = await tx.candidate.findMany({
        where: { eventId },
        select: { email: true },
      });
      const emails = new Set(
        existing.map((c) => c.email?.toLowerCase()).filter(Boolean),
      );
      const last = await tx.candidate.aggregate({
        where: { eventId },
        _max: { csvRowNumber: true },
      });
      let rowNumber = last._max.csvRowNumber ?? 0;
      const errors = [...parsed.errors];
      let skipped = parsed.skipped;
      const rows = parsed.rows.filter((row) => {
        if (!emails.has(row.email)) return true;
        errors.push({
          row: row.row,
          field: "email",
          reason: `Candidat existant : ${row.email}`,
        });
        skipped++;
        return false;
      });
      let inserted = 0;
      const importBatch = await tx.importBatch.create({ data: {
        eventId, filename: file.name, importedBy: actor.id, columns: parsed.headers,
      } });
      for (let i = 0; i < rows.length; i += 100) {
        const batch = rows
          .slice(i, i + 100)
          .map((candidate) => ({
            nom: candidate.nom,
            prenom: candidate.prenom,
            email: candidate.email,
            telephone: candidate.telephone,
            extraData: candidate.extraData,
            eventId,
            csvRowNumber: ++rowNumber,
            importId: importBatch.id,
            sourceRowNumber: candidate.row,
          }));
        const saved = await tx.candidate.createMany({ data: batch });
        inserted += saved.count;
      }
      const coverage = await distributeAssignments(tx, eventId, actor.id);
      if (inserted > 0 && hasShortage(coverage))
        rejectShortage("Import annulé, aucune candidature enregistrée : toutes n’auraient pas leurs évaluateurs.", coverage);
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { identityColumns: true } });
      await tx.event.update({
        where: { id: eventId },
        data: {
          csvOriginalFilename: file.name,
          csvColumns: parsed.headers,
          identityColumns: mergeIdentityColumns(current.identityColumns, parsed.identity),
        },
      });
      await tx.log.create({
        data: {
          userId: actor.id,
          action: "IMPORT_CANDIDATES",
          entityType: "Event",
          entityId: eventId,
          details: { inserted, skipped, failed: parsed.failed },
        },
      });
      return { inserted, skipped, failed: parsed.failed, errors, coverage };
    },
    { maxWait: 30000, timeout: 120000 },
  );
  return NextResponse.json(result, {
    status: result.inserted === 0 && result.failed > 0 ? 422 : 200,
  });
});
