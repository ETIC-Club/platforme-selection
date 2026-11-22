import Papa from "papaparse";
import type { Prisma } from "@prisma/client";
import type { CsvImportRowError } from "./types";
import { HttpError } from "./auth";

const columns: Record<string, string> = {
  nom: "nom",
  prenom: "prenom",
  email: "email",
  telephone: "telephone",
  tel: "telephone",
  phone: "telephone",
  education: "education",
  formation: "education",
  bio: "bio",
  cv_url: "cvUrl",
  cv: "cvUrl",
  github_url: "githubUrl",
  github: "githubUrl",
  competences: "competences",
  compétences: "competences",
  skills: "competences",
};
export function parseCandidateCsv(text: string) {
  const parsed = Papa.parse<Record<string, unknown>>(
    text.replace(/^\uFEFF/, ""),
    {
      header: true,
      skipEmptyLines: false,
      transformHeader: (h) => h.trim().toLowerCase(),
      transform: (value) => value.trim(),
    },
  );
  const headers = parsed.meta.fields ?? [];
  for (const field of ["nom", "prenom", "email"])
    if (!headers.includes(field))
      throw new HttpError(400, `Colonne requise manquante : ${field}.`);
  if (!parsed.data.length || parsed.data.length > 5000)
    throw new HttpError(
      400,
      "Le fichier doit contenir entre 1 et 5000 lignes.",
    );
  const badRows = new Map<number, string>();
  for (const error of parsed.errors) {
    if (error.row === undefined)
      throw new HttpError(400, "Fichier CSV invalide.");
    badRows.set(error.row, error.message);
  }
  const errors: CsvImportRowError[] = [];
  const rows: Array<{
    row: number;
    nom: string;
    prenom: string;
    email: string;
    telephone: string | null;
    extraData: Prisma.InputJsonObject;
  }> = [];
  const seen = new Set<string>();
  let skipped = 0;
  let failed = 0;
  parsed.data.forEach((raw, index) => {
    const row = index + 2;
    if (Object.values(raw).every((value) => typeof value === "string" && !value.trim())) return;
    if (
      badRows.has(index) ||
      Object.values(raw).some((value) => typeof value !== "string")
    ) {
      errors.push({
        row,
        reason: badRows.get(index) ?? "Nombre de colonnes invalide.",
      });
      failed++;
      return;
    }
    const mapped: Record<string, string> = Object.create(null);
    const extra: Record<string, string | string[]> = Object.create(null);
    for (const [key, value] of Object.entries(raw)) {
      if (Object.hasOwn(columns, key))
        mapped[columns[key]] = String(value).trim();
      else if (
        !["__proto__", "constructor", "prototype", "__parsed_extra"].includes(
          key,
        ) &&
        value
      )
        extra[key] = String(value).trim();
    }
    const email = mapped.email?.toLowerCase();
    if (
      !mapped.nom ||
      !mapped.prenom ||
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      errors.push({ row, reason: "Nom, prénom et email valide requis." });
      failed++;
      return;
    }
    if (seen.has(email)) {
      errors.push({
        row,
        field: "email",
        reason: `Doublon dans le fichier : ${email}`,
      });
      skipped++;
      return;
    }
    seen.add(email);
    for (const key of ["education", "bio", "cvUrl", "githubUrl"])
      if (mapped[key]) extra[key] = mapped[key];
    if (mapped.competences)
      extra.competences = mapped.competences
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
    rows.push({
      row,
      nom: mapped.nom,
      prenom: mapped.prenom,
      email,
      telephone: mapped.telephone || null,
      extraData: extra,
    });
  });
  if (!rows.length && !failed && !skipped) throw new HttpError(400, "Le fichier ne contient aucun candidat.");
  return { rows, errors, skipped, failed, headers };
}
