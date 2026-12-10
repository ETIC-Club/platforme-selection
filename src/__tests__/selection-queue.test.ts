// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signSession } from "@/lib/session";
import { POST as claim, PATCH as renew, DELETE as release } from "@/app/api/events/[id]/queue/route";
import { POST as evaluate } from "@/app/api/evaluations/route";
import { GET as candidates } from "@/app/api/events/[id]/candidates/route";

const enabled = !!process.env.TEST_DATABASE_URL;
if (enabled && process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) throw new Error("Isolated test database required.");
const prefix = `queue-${Date.now()}`;
const ids: string[] = [];
const events: string[] = [];
const tokens: string[] = [];
const members: string[] = [];
let eventId: string;
let first: string;
let second: string;
function request(path: string, method: string, token?: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${path}`, { method, headers: {
    ...(token ? { cookie: `session=${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
const context = (id = eventId) => ({ params: Promise.resolve({ id: String(id) }) });
const pull = (index: number, id = eventId) => claim(request(`/api/events/${id}/queue`, "POST", tokens[index]), context(id));
const submit = (index: number, claim: { candidateId: string; leaseToken: string }, decision = "en_attente") => evaluate(request("/api/evaluations", "POST", tokens[index], { ...claim, decision }));

describe.skipIf(!enabled)("shared selection queue with real database concurrency", () => {
  beforeAll(async () => {
    const event = await prisma.event.create({ data: { name: prefix, nbEvalRh: 2, nbEvalTechnique: 1 } });
    eventId = event.id; events.push(event.id);
    for (let i = 0; i < 5; i++) {
      const user = await prisma.user.create({ data: { email: `${prefix}-${i}@example.test`, selectorType: i === 3 ? "Technique" : "RH", isSuperAdmin: i === 4 } });
      ids.push(user.id);
      tokens.push(await signSession({ userId: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin }));
      if (i < 4) {
        const member = await prisma.eventSelector.create({ data: { eventId, userId: user.id, selectorType: i === 3 ? "Technique" : "RH" } });
        members.push(member.id);
      }
    }
    for (let i = 1; i <= 2; i++) {
      const candidate = await prisma.candidate.create({ data: { eventId, csvRowNumber: i, prenom: `C${i}`, email: `${prefix}-c${i}@example.test` } });
      if (i === 1) first = candidate.id; else second = candidate.id;
    }
  });
  afterAll(async () => {
    await prisma.log.deleteMany({ where: { userId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("rejects anonymous/admin/cross-event claims and invalid origins", async () => {
    expect((await claim(request(`/api/events/${eventId}/queue`, "POST"), context())).status).toBe(401);
    expect((await pull(4)).status).toBe(403);
    const other = await prisma.event.create({ data: { name: `${prefix}-other`, nbEvalRh: 1 } }); events.push(other.id);
    expect((await pull(0, other.id)).status).toBe(403);
    const req = request(`/api/events/${eventId}/queue`, "POST", tokens[0]);
    req.headers.set("origin", "https://wrong.example");
    expect((await claim(req, context())).status).toBe(403);
  });

  it("atomically caps simultaneous RH claims and keeps Technical slots independent", async () => {
    const concurrent = async (indices: number[]) => Promise.all(indices.map(async (index) => {
      const response = await pull(index); expect(response.status).toBe(200); return response.json();
    }));
    const results = [...await concurrent([0, 1]), ...await concurrent([2, 3])];
    expect(results.slice(0, 3).map((r) => r.candidateId).sort()).toEqual([first, first, second].sort());
    expect(results[3].candidateId).toBe(first);
    expect(await prisma.assignment.count({ where: { candidateId: first, eventSelector: { selectorType: "RH" } } })).toBe(2);
    const again = await Promise.all(Array.from({ length: 5 }, async () => (await pull(0)).json()));
    expect(new Set(again.map((r) => r.leaseToken)).size).toBe(1);
    expect(await prisma.assignment.count({ where: { eventSelectorId: members[0] } })).toBe(1);
  });

  it("only reveals reserved candidates with permitted fields", async () => {
    const own = await (await pull(0)).json();
    const response = await candidates(request(`/api/events/${eventId}/candidates`, "GET", tokens[0]), context());
    const rows = (await response.json()).candidates;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(own.candidateId);
    expect(rows[0].email).toBe("");
    expect((await submit(0, { candidateId: own.candidateId, leaseToken: "forged" })).status).toBe(409);
  });

  it("treats pending as complete, never gives the same selector the same candidate again, and supports idempotent retries", async () => {
    const own = await (await pull(0)).json();
    expect((await submit(0, own)).status).toBe(200);
    expect((await submit(0, own)).status).toBe(200);
    expect(await prisma.evaluationHistory.count({ where: { evaluation: { assignment: { eventSelectorId: members[0] } } } })).toBe(1);
    const next = await (await pull(0)).json();
    expect(next.candidateId).not.toBe(own.candidateId);
    expect(next.candidateId).toBeTruthy();
    const other = await (await pull(3)).json();
    expect(other.candidateId).toBe(first);
  });

  it("renews active leases, rejects expired submissions, and reclaims abandoned slots with a new token", async () => {
    const old = await (await pull(1)).json();
    expect((await renew(request(`/api/events/${eventId}/queue`, "PATCH", tokens[1], old), context())).status).toBe(200);
    await prisma.assignment.updateMany({ where: { eventSelectorId: members[1], evaluation: { is: null } }, data: { leaseExpiresAt: new Date(0) } });
    expect((await submit(1, old)).status).toBe(409);
    const renewed = await (await pull(1)).json();
    expect(renewed.candidateId).toBe(old.candidateId);
    expect(renewed.leaseToken).not.toBe(old.leaseToken);
    expect((await submit(1, old)).status).toBe(409);
    expect((await submit(1, renewed, "rejeter")).status).toBe(200);
    // The first candidate now has both RH decisions; no more RH claims can consume it.
    const next = await (await pull(1)).json();
    expect(next.candidateId === null || next.candidateId === second).toBe(true);
  });

  it("releases explicitly, enforces workload caps and retains reviews by deactivated selectors", async () => {
    const own = await (await pull(0)).json();
    if (own.candidateId) expect((await release(request(`/api/events/${eventId}/queue`, "DELETE", tokens[0], own), context())).status).toBe(200);
    await prisma.eventSelector.update({ where: { id: members[0] }, data: { targetCandidates: 1 } });
    expect(await (await pull(0)).json()).toMatchObject({ candidateId: null, reason: "capacity" });
    await prisma.eventSelector.update({ where: { id: members[0] }, data: { isActive: false } });
    const peer = await (await pull(2)).json();
    expect(peer.candidateId === null || peer.candidateId === second).toBe(true);
    expect((await pull(0)).status).toBe(403);
    expect(await prisma.evaluation.count({ where: { assignment: { eventSelectorId: members[0] }, decision: "en_attente" } })).toBe(1);
  });

  it("gives an abandoned last slot to a waiting selector without preallocations", async () => {
    const event = await prisma.event.create({ data: { name: `${prefix}-reclaim`, nbEvalRh: 1 } }); events.push(event.id);
    await prisma.eventSelector.createMany({ data: [0, 1].map((i) => ({ eventId: event.id, userId: ids[i], selectorType: "RH" as const })) });
    const candidate = await prisma.candidate.create({ data: { eventId: event.id, csvRowNumber: 1 } });
    const original = await (await pull(0, event.id)).json();
    expect(original.candidateId).toBe(candidate.id);
    expect(await (await pull(1, event.id)).json()).toMatchObject({ candidateId: null, reason: "empty" });
    await prisma.assignment.updateMany({ where: { candidateId: candidate.id }, data: { leaseExpiresAt: new Date(0) } });
    const reclaimed = await (await pull(1, event.id)).json();
    expect(reclaimed.candidateId).toBe(candidate.id);
    expect(reclaimed.leaseToken).not.toBe(original.leaseToken);
    expect((await submit(0, original)).status).toBe(403);
    expect((await submit(1, reclaimed)).status).toBe(200);
    expect(await (await pull(0, event.id)).json()).toMatchObject({ candidateId: null });
    expect(await prisma.evaluation.count({ where: { assignment: { candidateId: candidate.id } } })).toBe(1);
  });

  it("prevents submissions beyond a lowered requirement and stops claims on closure", async () => {
    const own = await (await pull(3)).json();
    await prisma.event.update({ where: { id: eventId }, data: { nbEvalTechnique: 0 } });
    expect((await submit(3, own, "accepter")).status).toBe(409);
    await prisma.event.update({ where: { id: eventId }, data: { status: "termine" } });
    expect(await (await pull(3)).json()).toMatchObject({ candidateId: null, reason: "closed" });
    expect((await submit(3, own)).status).toBe(409);
  });
});
