import { testId } from "./fixtures";
import { describe, expect, it } from "vitest";
import { planAssignments, type PlanInput, type PlanSelector, type Track } from "@/lib/assignment-plan";

const ids = (n: number) => Array.from({ length: n }, (_, i) => testId(i + 1));
const selector = (inputId: number | string, type: Track, capacity: number | null = null, held: Array<number | string> = [], locked = false): PlanSelector => ({
  id: typeof inputId === "number" ? testId(inputId) : inputId, type, capacity,
  assignments: held.map((candidateId, index) => ({ id: testId(1000 + Number.parseInt(String(inputId).slice(-8), 16) * 1000 + index), candidateId: typeof candidateId === "number" ? testId(candidateId) : candidateId, locked })),
});

// Applies a plan so that its result can be inspected (and planned again).
function apply(input: PlanInput) {
  const plan = planAssignments(input);
  const removed = new Set(plan.remove.map((r) => r.assignmentId));
  let nextId = 100000;
  const selectors = input.selectors.map((s) => ({
    ...s,
    assignments: [
      ...s.assignments.filter((a) => !removed.has(a.id)),
      ...plan.create.filter((c) => c.selectorId === s.id).map((c) => ({ id: testId(nextId++), candidateId: c.candidateId, locked: false })),
    ],
  }));
  return { plan, selectors };
}
const holders = (selectors: PlanSelector[], type: Track, candidateId: string) =>
  selectors.filter((s) => s.type === type && s.assignments.some((a) => a.candidateId === candidateId)).length;

describe("assignment planner", () => {
  it("covers every candidate with automatic capacity and balances the work", () => {
    const { plan, selectors } = apply({ candidateIds: ids(30), required: { RH: 2, Technique: 2 }, rebalance: true,
      selectors: [selector(1, "RH"), selector(2, "RH"), selector(3, "RH"), selector(4, "Technique"), selector(5, "Technique")] });
    expect(plan.coverage).toMatchObject({ fullyAssignedCandidates: 30, missingRh: 0, missingTechnique: 0, reasons: [] });
    expect(selectors.slice(0, 3).map((s) => s.assignments.length)).toEqual([20, 20, 20]);
    expect(selectors.slice(3).map((s) => s.assignments.length)).toEqual([30, 30]);
  });

  it("shares a shortage instead of leaving the last candidates with nobody (AUP5 case)", () => {
    const { plan, selectors } = apply({ candidateIds: ids(30), required: { RH: 10, Technique: 10 }, rebalance: true,
      selectors: [...[1, 2].map((i) => selector(i, "RH", 20)), ...[3, 4, 5, 6, 7].map((i) => selector(i, "Technique", 20))] });
    expect(plan.coverage.unassignedCandidates).toBe(0);
    for (const c of ids(30)) {
      expect(holders(selectors, "RH", c)).toBeGreaterThanOrEqual(1);
      expect(holders(selectors, "Technique", c)).toBeGreaterThanOrEqual(3);
    }
    expect(plan.coverage.reasons.join(" ")).toContain("seulement 2 sélecteur(s)");
  });

  it("gives work to a selector added after the import, while nothing is evaluated", () => {
    const { selectors, plan } = apply({ candidateIds: ids(10), required: { RH: 1, Technique: 0 }, rebalance: true,
      selectors: [selector(1, "RH", null, ids(10)), selector(2, "RH")] });
    expect(selectors.map((s) => s.assignments.length)).toEqual([5, 5]);
    expect(plan.coverage.fullyAssignedCandidates).toBe(10);
  });

  it("frees surplus assignments when the requirement is lowered before the selection starts", () => {
    const { selectors } = apply({ candidateIds: ids(4), required: { RH: 1, Technique: 0 }, rebalance: true,
      selectors: [selector(1, "RH", null, ids(4)), selector(2, "RH", null, ids(4))] });
    for (const c of ids(4)) expect(holders(selectors, "RH", c)).toBe(1);
  });

  it("never removes anything once the selection has started", () => {
    const { plan } = apply({ candidateIds: ids(6), required: { RH: 1, Technique: 0 }, rebalance: false,
      selectors: [selector(1, "RH", 2, ids(6)), selector(2, "RH")] });
    expect(plan.remove).toEqual([]);
    expect(plan.create).toEqual([]);
  });

  it("never removes or moves evaluated work, even while rebalancing", () => {
    const { plan } = apply({ candidateIds: ids(4), required: { RH: 1, Technique: 0 }, rebalance: true,
      selectors: [selector(1, "RH", 1, ids(4), true), selector(2, "RH")] });
    expect(plan.remove).toEqual([]);
  });

  it("reshuffles pending work when earlier choices block the last places", () => {
    // Selector 2 (1 place) holds candidate 1; candidate 2 can only be completed if that moves.
    const { plan } = apply({ candidateIds: ids(2), required: { RH: 2, Technique: 0 }, rebalance: true,
      selectors: [selector(1, "RH", 2, [1]), selector(2, "RH", 1, [1]), selector(3, "RH", 1)] });
    expect(plan.coverage.missingRh).toBe(0);
  });

  it("is complete whenever a complete distribution exists, respects capacities, and is stable", () => {
    let seed = 7;
    const random = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
    for (let run = 0; run < 3000; run++) {
      const candidates = 1 + random(12), count = 1 + random(6), required = 1 + random(count);
      const selectors = ids(count).map((id) => selector(id, "RH", random(3) === 0 ? null : 1 + random(candidates + 2)));
      const input: PlanInput = { candidateIds: ids(candidates), required: { RH: required, Technique: 0 }, selectors, rebalance: true };
      const first = apply(input);
      const places = selectors.reduce((sum, s) => sum + Math.min(s.capacity ?? candidates, candidates), 0);
      const feasible = places >= candidates * required;
      expect(first.plan.coverage.missingRh === 0, `run ${run}`).toBe(feasible);
      for (const s of first.selectors) {
        expect(s.assignments.length).toBeLessThanOrEqual(s.capacity ?? candidates);
        expect(new Set(s.assignments.map((a) => a.candidateId)).size).toBe(s.assignments.length);
      }
      if (feasible) {
        const again = planAssignments({ ...input, selectors: first.selectors });
        expect([again.create.length, again.remove.length], `run ${run} stable`).toEqual([0, 0]);
      }
    }
  });
});
