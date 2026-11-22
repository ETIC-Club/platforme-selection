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
export function safeWebUrl(value: string | undefined) {
  if (!value) return null;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}
