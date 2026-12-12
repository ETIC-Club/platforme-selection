export function normalizeProjects(value: unknown): Array<{ title: string; description: string; tags: string[]; link?: string }> {
  if (typeof value === "string") {
    const text = value;
    try { value = JSON.parse(text); } catch { return text.trim() ? [{ title: "Projet", description: text, tags: [] }] : []; }
  }
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item !== "object" || !item) return { title: String(item), description: "", tags: [] };
    return { title: String(item.title ?? "Projet"), description: String(item.description ?? ""), tags: Array.isArray(item.tags) ? item.tags.map(String) : [], ...(typeof item.link === "string" ? { link: item.link } : {}) };
  });
}
export interface CandidateAnswer { column: string; value: string }

/**
 * The candidate's (already permission-filtered) CSV answers in the column order
 * of the imported file. Structured legacy projects are rendered separately.
 */
export function candidateAnswers(extra: Record<string, unknown>, batchColumns: unknown): CandidateAnswer[] {
  const order = new Set([...(Array.isArray(batchColumns) ? batchColumns.map(String) : []), ...Object.keys(extra)]);
  return [...order].flatMap((column) => {
    const raw = extra[column];
    if (column === "projets" || raw === undefined || raw === null) return [];
    const value = Array.isArray(raw) ? raw.map(String).join(", ") : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
    return value.trim() ? [{ column, value }] : [];
  });
}

export function safeWebUrl(value: string | undefined) {
  if (!value) return null;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}
