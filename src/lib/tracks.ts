// Tracks split the accepted participants by the value of one CSV column — for a
// training camp, the formation each candidate chose. Pure helpers: no database.

export type TrackQuotas = Record<string, number>;
type Decision = "accepter" | "rejeter" | "en_attente" | null | undefined;

/** A column is offered as a split when its answers fall into a few categories. */
export const MAX_TRACK_VALUES = 20;

export function parseTrackQuotas(value: unknown): TrackQuotas {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, quota]) => Number.isSafeInteger(quota) && (quota as number) >= 0)) as TrackQuotas;
}

export function trackValueOf(extraData: unknown, trackField: string | null | undefined): string | null {
  if (!trackField || !extraData || typeof extraData !== "object") return null;
  const value = (extraData as Record<string, unknown>)[trackField];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Columns that look like a multiple-choice question: 2 to MAX_TRACK_VALUES distinct
 * answers, and answers that repeat (at most ⅔ as many distinct values as answers),
 * which rules out free text, e-mails and identifiers even in a small file.
 */
export function categoricalColumns(columns: string[], rows: unknown[]) {
  return columns.flatMap((column) => {
    const counts = new Map<string, number>();
    let answered = 0;
    for (const row of rows) {
      const value = trackValueOf(row, column);
      if (value) { answered++; counts.set(value, (counts.get(value) ?? 0) + 1); }
      if (counts.size > MAX_TRACK_VALUES) return [];
    }
    if (counts.size < 2 || counts.size * 3 > answered * 2) return [];
    return [{ column, values: [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)) }];
  });
}

/**
 * Evaluation score from 0 to 100: Accepter = 1, En attente = ½, Refuser = 0,
 * averaged over the decisions recorded. Null while nobody has decided.
 */
export function evaluationScore(decisions: Decision[]) {
  const recorded = decisions.filter((d): d is NonNullable<Decision> => !!d);
  const accepts = recorded.filter((d) => d === "accepter").length;
  const rejects = recorded.filter((d) => d === "rejeter").length;
  const pending = recorded.length - accepts - rejects;
  const score = recorded.length ? Math.round(((accepts + pending / 2) / recorded.length) * 100) : null;
  return { score, accepts, rejects, pending, decided: recorded.length };
}

/** Best first: score, then number of favourable decisions, then registration order. */
export function compareRanking(
  a: { score: number | null; accepts: number; decided: number; order: number },
  b: { score: number | null; accepts: number; decided: number; order: number },
) {
  return (b.score ?? -1) - (a.score ?? -1) || b.accepts - a.accepts || b.decided - a.decided || a.order - b.order;
}
