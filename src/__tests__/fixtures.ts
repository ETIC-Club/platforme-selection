/** Stable, valid UUIDs keep fixtures readable without relying on numeric database keys. */
export const testId = (index: number) => `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
