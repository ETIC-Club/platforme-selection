// Pure assignment planner (no database), so every distribution rule is unit-testable.

export type Track = "RH" | "Technique";
export const TRACKS: Track[] = ["RH", "Technique"];

export interface PlanSelector {
  id: string;
  type: Track;
  /** Maximum number of candidates; null means automatic (no limit). */
  capacity: number | null;
  /** `locked` assignments carry an evaluation and are never removed or moved. */
  assignments: Array<{ id: string; candidateId: string; locked: boolean }>;
}

export interface PlanInput {
  candidateIds: string[];
  required: Record<Track, number>;
  selectors: PlanSelector[];
  /**
   * True while nobody has evaluated yet: pending assignments may then be trimmed
   * and moved to get a complete, balanced distribution. Otherwise only add.
   */
  rebalance: boolean;
}

export interface Coverage {
  assignedCandidates: number;
  unassignedCandidates: number;
  fullyAssignedCandidates: number;
  missingRh: number;
  missingTechnique: number;
  /** One human-readable explanation per track that is short of evaluators. */
  reasons: string[];
}

interface Working {
  id: string;
  capacity: number | null;
  held: Set<string>;
  locked: Set<string>;
}

const hasRoom = (s: Working) => s.capacity === null || s.held.size < s.capacity;

function countHolders(candidateIds: string[], selectors: Working[]) {
  const counts = new Map(candidateIds.map((id) => [id, 0]));
  for (const s of selectors)
    for (const id of s.held) if (counts.has(id)) counts.set(id, counts.get(id)! + 1);
  return counts;
}

// Selectors able to take this candidate, the one with the most free places first.
// An automatic selector can hold at most every candidate, so among automatic
// selectors this is simply "least loaded first".
function eligible(candidateId: string, selectors: Working[], total: number) {
  const room = (s: Working) => (s.capacity ?? total) - s.held.size;
  return selectors
    .filter((s) => !s.held.has(candidateId) && hasRoom(s))
    .sort((a, b) => room(b) - room(a) || a.held.size - b.held.size || a.id.localeCompare(b.id));
}

// Level by level: every candidate gets a 1st evaluator before anyone gets a 2nd,
// so a shortage is shared instead of leaving the last candidates with nobody.
function fillFairly(candidateIds: string[], required: number, selectors: Working[]) {
  const counts = countHolders(candidateIds, selectors);
  const order = [...candidateIds].sort((a, b) => counts.get(a)! - counts.get(b)! || a.localeCompare(b));
  for (let level = 1; level <= required; level++)
    for (const candidateId of order) {
      if (counts.get(candidateId)! >= level) continue;
      const [best] = eligible(candidateId, selectors, candidateIds.length);
      if (!best) continue;
      best.held.add(candidateId);
      counts.set(candidateId, counts.get(candidateId)! + 1);
    }
}

// Candidate by candidate: always succeeds from an empty state whenever a complete
// distribution exists (greedy on largest remaining capacity).
function fillCompletely(candidateIds: string[], required: number, selectors: Working[]) {
  for (const candidateId of candidateIds)
    for (const selector of eligible(candidateId, selectors, candidateIds.length).slice(0, required))
      selector.held.add(candidateId);
}

const isComplete = (candidateIds: string[], required: number, selectors: Working[]) =>
  [...countHolders(candidateIds, selectors).values()].every((n) => n >= required);

function trimExcess(candidateIds: string[], required: number, selectors: Working[]) {
  const counts = countHolders(candidateIds, selectors);
  for (const candidateId of candidateIds) {
    const removable = selectors
      .filter((s) => s.held.has(candidateId) && !s.locked.has(candidateId))
      .sort((a, b) => b.held.size - a.held.size || b.id.localeCompare(a.id));
    for (const s of removable.slice(0, Math.max(0, counts.get(candidateId)! - required)))
      s.held.delete(candidateId);
  }
}

function enforceCapacity(candidateIds: string[], selectors: Working[]) {
  for (const s of selectors) {
    if (s.capacity === null || s.held.size <= s.capacity) continue;
    const counts = countHolders(candidateIds, selectors);
    const removable = [...s.held]
      .filter((id) => !s.locked.has(id))
      .sort((a, b) => counts.get(b)! - counts.get(a)! || b.localeCompare(a));
    for (const id of removable.slice(0, s.held.size - s.capacity)) s.held.delete(id);
  }
}

// Moves pending work from the busiest selectors to the idlest (e.g. one added late).
function balance(selectors: Working[]) {
  const moveOne = () => {
    const busiest = [...selectors].sort((a, b) => b.held.size - a.held.size || a.id.localeCompare(b.id));
    for (const from of busiest)
      for (const to of [...busiest].reverse()) {
        if (from.held.size - to.held.size < 2) break;
        if (!hasRoom(to)) continue;
        const candidateId = [...from.held].reverse().find((id) => !from.locked.has(id) && !to.held.has(id));
        if (candidateId === undefined) continue;
        from.held.delete(candidateId);
        to.held.add(candidateId);
        return true;
      }
    return false;
  };
  while (moveOne());
}

export function measureCoverage(input: Omit<PlanInput, "rebalance">): Coverage {
  const { candidateIds, required, selectors } = input;
  const total: Record<Track, number> = { RH: 0, Technique: 0 };
  const full = new Set(candidateIds);
  const anyone = new Set<string>();
  const reasons: string[] = [];
  for (const type of TRACKS) {
    const pool = selectors.filter((s) => s.type === type);
    const counts = new Map(candidateIds.map((id) => [id, 0]));
    for (const s of pool)
      for (const a of s.assignments) if (counts.has(a.candidateId)) counts.set(a.candidateId, counts.get(a.candidateId)! + 1);
    for (const [id, n] of counts) {
      if (n) anyone.add(id);
      if (n < required[type]) full.delete(id);
      total[type] += Math.max(0, required[type] - n);
    }
    if (!total[type]) continue;
    const label = type === "RH" ? "RH" : "Technique";
    if (pool.length < required[type])
      reasons.push(`${label} : ${required[type]} évaluateur(s) requis par candidature mais seulement ${pool.length} sélecteur(s) actif(s). Ajoutez-en ${required[type] - pool.length}.`);
    else {
      const places = pool.reduce((sum, s) => sum + Math.min(s.capacity ?? candidateIds.length, candidateIds.length), 0);
      reasons.push(`${label} : ${total[type]} affectation(s) impossible(s) avec les capacités actuelles (${places} places pour ${candidateIds.length * required[type]} nécessaires). Augmentez les capacités ou mettez-les en automatique.`);
    }
  }
  return {
    assignedCandidates: anyone.size,
    unassignedCandidates: candidateIds.length - anyone.size,
    fullyAssignedCandidates: full.size,
    missingRh: total.RH,
    missingTechnique: total.Technique,
    reasons,
  };
}

export function planAssignments({ candidateIds, required, selectors, rebalance }: PlanInput) {
  const create: Array<{ candidateId: string; selectorId: string; type: Track }> = [];
  const remove: Array<{ assignmentId: string; candidateId: string; selectorId: string; type: Track }> = [];
  const result: PlanSelector[] = [];

  for (const type of TRACKS) {
    const pool = selectors.filter((s) => s.type === type);
    const working = (): Working[] =>
      pool.map((s) => ({
        id: s.id,
        capacity: s.capacity,
        held: new Set(s.assignments.map((a) => a.candidateId)),
        locked: new Set(s.assignments.filter((a) => a.locked).map((a) => a.candidateId)),
      }));
    let state = working();
    const need = required[type];

    if (rebalance) {
      trimExcess(candidateIds, need, state);
      enforceCapacity(candidateIds, state);
    }
    fillFairly(candidateIds, need, state);
    if (rebalance) {
      // Earlier choices can block the last places: retry from the evaluated work only.
      if (!isComplete(candidateIds, need, state)) {
        const fresh = working().map((s) => ({ ...s, held: new Set(s.locked) }));
        if (fresh.every((s) => !s.locked.size)) {
          fillCompletely(candidateIds, need, fresh);
          if (isComplete(candidateIds, need, fresh)) state = fresh;
        }
      }
      balance(state);
    }

    for (const selector of pool) {
      const held = state.find((s) => s.id === selector.id)!.held;
      const before = new Map(selector.assignments.map((a) => [a.candidateId, a]));
      for (const a of selector.assignments)
        if (!held.has(a.candidateId)) remove.push({ assignmentId: a.id, candidateId: a.candidateId, selectorId: selector.id, type });
      for (const candidateId of held)
        if (!before.has(candidateId)) create.push({ candidateId, selectorId: selector.id, type });
      result.push({
        ...selector,
        assignments: [...held].map((candidateId) => before.get(candidateId) ?? { id: "", candidateId, locked: false }),
      });
    }
  }

  return { create, remove, coverage: measureCoverage({ candidateIds, required, selectors: result }) };
}
