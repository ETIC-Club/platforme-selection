import Papa from "papaparse";
import type { Prisma } from "@prisma/client";
import type { CsvImportRowError } from "./types";
import { HttpError } from "./auth";
import { cleanHeader, identityOf, safeFieldName, type IdentityColumns, type IdentityKey } from "./field-policy";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Cleans headers and numbers repeats: a form can ask "Lien GitHub" once per formation. */
function uniqueHeaders(raw: string[]) {
  const seen = new Map<string, number>();
  return raw.map((header, index) => {
    let name = cleanHeader(header) || `Colonne ${index + 1}`;
    if (!safeFieldName(name)) name = `Colonne ${index + 1}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name} (${count})`;
  });
}

export function parseCandidateCsv(text: string) {
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { header: false, skipEmptyLines: false });
  const [headerRow, ...records] = parsed.data;
  if (!headerRow?.some((cell) => cell.trim())) throw new HttpError(400, "Le fichier ne contient pas de ligne d’en-tête.");
  const headers = uniqueHeaders(headerRow);

  const identity: IdentityColumns = {};
  headers.forEach((header) => {
    const key = identityOf(header);
    if (key) identity[key] = [...(identity[key] ?? []), header];
  });
  if (!identity.email)
    throw new HttpError(400, `Aucune colonne e-mail détectée : elle sert à repérer les doublons. Colonnes trouvées : ${headers.join(", ")}.`);
  // Papa leaves one empty record after a trailing newline.
  while (records.length && records[records.length - 1].every((cell) => !cell.trim())) records.pop();
  if (!records.length || records.length > 5000)
    throw new HttpError(400, "Le fichier doit contenir entre 1 et 5000 lignes.");

  const badRows = new Map<number, string>();
  for (const error of parsed.errors) {
    if (error.row === undefined) throw new HttpError(400, "Fichier CSV invalide.");
    badRows.set(error.row, error.message);
  }

  const errors: CsvImportRowError[] = [];
  const rows: Array<{ row: number; nom: string | null; prenom: string | null; email: string; telephone: string | null; extraData: Prisma.InputJsonObject }> = [];
  const seen = new Set<string>();
  let skipped = 0;
  let failed = 0;
  records.forEach((cells, index) => {
    const row = index + 2; // record number, header = 1
    if (cells.every((cell) => !cell.trim())) return;
    if (badRows.has(index + 1) || cells.length !== headers.length) {
      errors.push({ row, reason: badRows.get(index + 1) ?? "Nombre de colonnes invalide." });
      failed++;
      return;
    }
    const extra: Record<string, string> = {};
    headers.forEach((header, column) => {
      const value = cells[column].trim();
      if (value) extra[header] = value;
    });
    const first = (key: IdentityKey) => identity[key]?.map((header) => extra[header]).find(Boolean) ?? null;
    const email = first("email")?.toLowerCase();
    if (!email || !EMAIL.test(email)) {
      errors.push({ row, field: identity.email?.[0], reason: "Adresse e-mail valide requise." });
      failed++;
      return;
    }
    if (seen.has(email)) {
      errors.push({ row, field: identity.email?.[0], reason: `Doublon dans le fichier : ${email}` });
      skipped++;
      return;
    }
    seen.add(email);
    rows.push({ row, nom: first("nom"), prenom: first("prenom"), email, telephone: first("telephone"), extraData: extra });
  });
  if (!rows.length && !failed && !skipped) throw new HttpError(400, "Le fichier ne contient aucun candidat.");
  return { rows, errors, skipped, failed, headers, identity };
}
