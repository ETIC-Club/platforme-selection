import { HttpError } from "./auth";
import type { Coverage } from "./assignment-plan";

type Missing = Pick<Coverage, "missingRh" | "missingTechnique" | "reasons">;

export const hasShortage = (coverage: Missing) => coverage.missingRh + coverage.missingTechnique > 0;

export const worsens = (before: Missing, after: Missing) =>
  after.missingRh > before.missingRh || after.missingTechnique > before.missingTechnique;

/**
 * Throwing inside the transaction rolls the whole operation back, so candidates
 * are never left without the evaluators they require.
 */
export function rejectShortage(message: string, coverage: Missing): never {
  throw new HttpError(409, `${message} ${coverage.reasons.join(" ")}`);
}
