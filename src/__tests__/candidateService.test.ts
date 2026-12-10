import { testId } from "./fixtures";
import { describe, expect, it, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({
  actor: { id: "00000000-0000-4000-8000-000000000007", isSuperAdmin: false },
  tx: {
    candidate: { findUnique: vi.fn() },
    assignment: { findFirst: vi.fn(), update: vi.fn() },
    evaluation: { upsert: vi.fn() },
    evaluationHistory: { create: vi.fn() },
    log: { create: vi.fn() },
  },
  lock: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  getActor: async () => mocks.actor,
  lockEvent: (...args: unknown[]) => mocks.lock(...args),
  HttpError: class extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (callback: (tx: typeof mocks.tx) => unknown) =>
      callback(mocks.tx),
  },
}));
import { submitCandidateEvaluation } from "@/services/candidateService";

describe("persisted candidate evaluations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.actor.isSuperAdmin = false;
    mocks.tx.candidate.findUnique.mockResolvedValue({
      id: testId(42),
      eventId: testId(3),
      finalStatus: null,
    });
    mocks.tx.assignment.findFirst.mockResolvedValue({
      id: testId(9),
      evaluation: { id: testId(2), decision: "rejeter", comment: "old" },
    });
    mocks.tx.evaluation.upsert.mockResolvedValue({
      id: testId(2),
      decision: "accepter",
    });
  });
  it("persists evaluation and history under the event lock without changing final status", async () => {
    const result = await submitCandidateEvaluation({
      candidateId: testId(42),
      decision: "accepter",
      comment: "saved",
    });
    expect(result.success).toBe(true);
    expect(mocks.lock).toHaveBeenCalledWith(mocks.tx, testId(3));
    expect(mocks.tx.evaluation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignmentId: testId(9) },
        update: expect.objectContaining({
          decision: "accepter",
          comment: "saved",
        }),
      }),
    );
    expect(mocks.tx.evaluationHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        previousDecision: "rejeter",
        newDecision: "accepter",
        modifiedBy: testId(7),
      }),
    });
    expect(mocks.tx.log.create).toHaveBeenCalled();
  });
  it("rejects candidates outside the authenticated selector assignments", async () => {
    mocks.tx.assignment.findFirst.mockResolvedValue(null);
    await expect(
      submitCandidateEvaluation({
        candidateId: testId(42),
        decision: "accepter",
        comment: "",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.tx.evaluation.upsert).not.toHaveBeenCalled();
  });
  it("propagates closed-event conflicts without saving", async () => {
    mocks.lock.mockRejectedValueOnce(
      Object.assign(new Error("closed"), { status: 409 }),
    );
    await expect(
      submitCandidateEvaluation({
        candidateId: testId(42),
        decision: "accepter",
        comment: "",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.tx.evaluation.upsert).not.toHaveBeenCalled();
  });
  it("does not permit administrator evaluations", async () => {
    mocks.actor.isSuperAdmin = true;
    await expect(
      submitCandidateEvaluation({
        candidateId: testId(42),
        decision: "accepter",
        comment: "",
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
