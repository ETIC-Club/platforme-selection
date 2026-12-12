// The imported CSV is the source of truth for candidate fields: every visibility
// permission is the exact (cleaned) header of a CSV column. The four identity
// columns below are also copied into dedicated database columns, so that search,
// deduplication and display work whatever the form called them.
export const IDENTITY_KEYS = ["nom", "prenom", "email", "telephone"] as const;
export type IdentityKey = (typeof IDENTITY_KEYS)[number];
export type IdentityColumns = Partial<Record<IdentityKey, string[]>>;

export const DENY_ALL = "__deny_all__";
const RESERVED = new Set(["__proto__", "constructor", "prototype", DENY_ALL]);
export const MAX_FIELD_LENGTH = 200;

export function safeFieldName(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_FIELD_LENGTH && !RESERVED.has(value);
}

/** Header as shown to people: Google Forms headers often carry trailing spaces and line breaks. */
export function cleanHeader(header: string) {
  return header.replace(/\s+/g, " ").trim().slice(0, MAX_FIELD_LENGTH);
}

/** Comparison key: case, accents and punctuation do not matter ("Adresse e-mail" → "adresse e mail"). */
export function headerKey(header: string) {
  return header.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Exact matches only: "Addresse mail de votre binôme" must not be taken for the candidate's e-mail.
const IDENTITY_ALIASES: Record<IdentityKey, string[]> = {
  nom: ["nom", "nom de famille", "last name", "lastname", "family name", "surname", "nom et prenom", "nom complet", "full name", "name"],
  prenom: ["prenom", "first name", "firstname", "given name"],
  email: ["email", "e mail", "mail", "adresse email", "adresse e mail", "adresse mail", "adresse electronique", "courriel", "email address"],
  telephone: ["telephone", "tel", "phone", "phone number", "mobile", "portable", "numero de telephone", "numero telephone", "num de telephone", "numero de tel"],
};

export function identityOf(header: string): IdentityKey | null {
  const key = headerKey(header);
  return IDENTITY_KEYS.find((identity) => IDENTITY_ALIASES[identity].includes(key)) ?? null;
}

export function mergeIdentityColumns(current: unknown, next: IdentityColumns): IdentityColumns {
  const merged: IdentityColumns = {};
  const base = current && typeof current === "object" && !Array.isArray(current) ? (current as IdentityColumns) : {};
  for (const key of IDENTITY_KEYS) {
    const values = [...(Array.isArray(base[key]) ? base[key] : []), ...(next[key] ?? [])];
    if (values.length) merged[key] = [...new Set(values)];
  }
  return merged;
}

/**
 * A permission on the CSV column "Adresse e-mail" also reveals the `email`
 * database column filled from it. Events imported before this rule granted the
 * identity keys directly, which keeps working because those names stay in the set.
 */
export function withIdentityFields(fields: Iterable<string>, identityColumns: unknown): Set<string> {
  const set = new Set(fields);
  const map = mergeIdentityColumns(identityColumns, {});
  for (const key of IDENTITY_KEYS) if (map[key]?.some((header) => set.has(header))) set.add(key);
  return set;
}

/** Column order of the imported files, oldest import first, then any other stored key. */
export function orderedColumns(batchColumns: unknown[], extraKeys: Iterable<string> = []) {
  const ordered = new Set<string>();
  for (const columns of batchColumns)
    if (Array.isArray(columns)) for (const column of columns) if (safeFieldName(column)) ordered.add(column);
  for (const key of extraKeys) if (safeFieldName(key)) ordered.add(key);
  return [...ordered];
}
