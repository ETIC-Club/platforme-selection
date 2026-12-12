// @vitest-environment node
import { testId } from "./fixtures";
import { isUuid } from "@/lib/uuid";
import { POST as pullQueue } from "@/app/api/events/[id]/queue/route";
import { GET as eventGet } from "@/app/api/events/[id]/route";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { resolve } from "node:path";
import { createApiRouter } from "../../server/api";
import { PATCH as configureEvent, DELETE as archiveEvent } from "@/app/api/events/[id]/route";
import { GET as managementGet } from "@/app/api/events/[id]/configuration/route";
import { POST as createEvent } from "@/app/api/events/route";
import { PATCH as selectorPatch } from "@/app/api/events/[id]/selectors/[selectorId]/route";
import { GET as logsGet } from "@/app/api/logs/route";
import { POST as sheetsExport } from "@/app/api/events/[id]/export/route";
import * as googleSheets from "@/lib/google-sheets";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signSession } from "@/lib/session";
import {
  GET as usersGet,
  POST as usersPost,
  PATCH as usersPatch,
} from "@/app/api/users/route";
import { GET as candidateGet } from "@/app/api/candidates/[candidateId]/route";
import { POST as importCsv } from "@/app/api/candidates/import/route";
import { POST as evaluate } from "@/app/api/evaluations/route";
import { POST as addSelector } from "@/app/api/events/[id]/selectors/route";
import { DELETE as removeSelector } from "@/app/api/events/[id]/selectors/[selectorId]/route";
import { POST as closeEvent } from "@/app/api/events/[id]/close/route";
import { PATCH as finalDecision } from "@/app/api/candidates/[candidateId]/decision/route";
import { GET as listCandidates } from "@/app/api/events/[id]/candidates-paginated/route";
import { GET as allCandidates } from "@/app/api/events/[id]/candidates/route";
import { GET as historyGet } from "@/app/api/history/route";
import { POST as commentPost } from "@/app/api/event-comments/route";
import { GET as rankingGet } from "@/app/api/events/[id]/ranking/route";

const enabled = !!process.env.TEST_DATABASE_URL;
// Explicit isolation: this suite must never run against the app's normal database.
if (enabled && process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL)
  throw new Error(
    "Set DATABASE_URL to TEST_DATABASE_URL before running database tests.",
  );
const prefix = `regression-${Date.now()}`;
let adminId: string;
let selectorUserId: string;
let outsiderId: string;
let eventId: string;
let selectorId: string;
let adminToken: string;
let selectorToken: string;
let outsiderToken: string;
const userIds: string[] = [];
const eventIds: string[] = [];
function request(
  path: string,
  method = "GET",
  token?: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return new NextRequest("http://localhost:3000" + path, {
    method,
    headers: {
      ...(token ? { cookie: `session=${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
function context(id: string) {
  return { params: Promise.resolve({ id: String(id) }) };
}
async function pull(id: string, token: string) {
  const response = await pullQueue(request(`/api/events/${id}/queue`, "POST", token), context(id));
  expect(response.status).toBe(200);
  return response.json();
}
function upload(
  token: string | undefined,
  csv: string,
  id = eventId,
  extraHeaders = {},
) {
  const form = new FormData();
  form.set("eventId", String(id));
  form.set("file", new File([csv], "candidates.csv", { type: "text/csv" }));
  return importCsv(
    new NextRequest("http://localhost:3000/api/candidates/import", {
      method: "POST",
      headers: {
        ...(token ? { cookie: `session=${token}` } : {}),
        ...extraHeaders,
      },
      body: form,
    }),
  );
}

describe.skipIf(!enabled)("database and API regressions", () => {
  beforeAll(async () => {
    const admin = await prisma.user.create({
      data: { email: `${prefix}-admin@example.com`, isSuperAdmin: true },
    });
    adminId = admin.id;
    userIds.push(admin.id);
    const selector = await prisma.user.create({
      data: { email: `${prefix}-selector@example.com`, selectorType: "RH" },
    });
    selectorUserId = selector.id;
    userIds.push(selector.id);
    const outsider = await prisma.user.create({
      data: { email: `${prefix}-outsider@example.com`, selectorType: "RH" },
    });
    outsiderId = outsider.id;
    userIds.push(outsider.id);
    for (const name of ["source", "other"]) {
      const event = await prisma.event.create({
        data: {
          name: `${prefix}-${name}`,
          nbEvalRh: 1,
          nbEvalTechnique: 0,
          quotaParticipants: 10,
        },
      });
      eventIds.push(event.id);
    }
    [eventId] = eventIds;
    const membership = await prisma.eventSelector.create({
      data: {
        eventId,
        userId: selectorUserId,
        selectorType: "RH",
        targetCandidates: 1000,
      },
    });
    selectorId = membership.id;
    adminToken = await signSession({
      userId: admin.id,
      email: admin.email,
      isSuperAdmin: true,
    });
    selectorToken = await signSession({
      userId: selector.id,
      email: selector.email,
      isSuperAdmin: false,
    });
    outsiderToken = await signSession({
      userId: outsider.id,
      email: outsider.email,
      isSuperAdmin: false,
    });
  });
  afterAll(async () => {
    await prisma.log.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });
  it("rejects anonymous APIs, forged admin headers, selector administration, and cross-origin writes", async () => {
    expect((await usersGet(request("/api/users"))).status).toBe(401);
    expect(
      (
        await upload(
          undefined,
          "nom,prenom,email\nA,B,c@example.com",
          eventId,
          { "x-user-role": "SUPER_ADMIN" },
        )
      ).status,
    ).toBe(401);
    expect(
      (await usersGet(request("/api/users", "GET", selectorToken))).status,
    ).toBe(403);
    expect(
      (
        await usersPost(
          request(
            "/api/users",
            "POST",
            adminToken,
            {},
            { origin: "http://attacker.example" },
          ),
        )
      ).status,
    ).toBe(403);
  });
  it("rejects malformed event identifiers instead of coercing prefixes", async () => {
    const alias = `${eventId}e1`;
    const response = await eventGet(
      request(`/api/events/${alias}`, "GET", selectorToken),
      { params: Promise.resolve({ id: alias }) },
    );
    expect(response.status).toBe(400);
    expect(
      (
        await eventGet(request("/api/events/not-a-number", "GET", adminToken), {
          params: Promise.resolve({ id: "not-a-number" }),
        })
      ).status,
    ).toBe(400);
  });
  it("uses UUID identifiers end to end and rejects numeric IDs and cursors", async () => {
    expect([adminId, selectorUserId, eventId, selectorId].every(isUuid)).toBe(true);
    expect((await eventGet(request(`/api/events/${eventId}`, "GET", adminToken), context(eventId))).status).toBe(200);
    expect((await eventGet(request("/api/events/1", "GET", adminToken), context("1"))).status).toBe(400);
    expect((await usersPatch(request("/api/users", "PATCH", adminToken, { id: 1, name: "Invalid numeric key" }))).status).toBe(400);
    expect((await listCandidates(request(`/api/events/${eventId}/candidates-paginated?cursor=1`, "GET", adminToken), context(eventId))).status).toBe(400);
    expect((await candidateGet(request("/api/candidates/1", "GET", adminToken), { params: Promise.resolve({ candidateId: "1" }) })).status).toBe(400);
    expect((await selectorPatch(request(`/api/events/${eventId}/selectors/1`, "PATCH", adminToken, { targetCandidates: 1 }), { params: Promise.resolve({ id: eventId, selectorId: "1" }) })).status).toBe(400);
  });
  it("enforces permissions, original row mapping, quota races, coverage, export retries and archival retention", async () => {
    const event = await prisma.event.create({ data: { name: `${prefix}-compliance`, quotaParticipants: 1, nbEvalRh: 1, nbEvalTechnique: 0, googleSheetUrl: "https://docs.google.com/spreadsheets/d/test-spreadsheet/edit" } });
    eventIds.push(event.id);
    const membership = await prisma.eventSelector.create({ data: { eventId: event.id, userId: selectorUserId, selectorType: "RH", targetCandidates: 1 } });
    const csv = "nom,prenom,email,bio\nA,One,a@example.test,Allowed answer\n\nBad,Row,bad,Invalid\nB,Two,b@example.test,Second answer\nC,Three,c@example.test,Third answer";
    // A capacity of 1 cannot cover 3 candidates: nothing at all is imported.
    expect((await upload(adminToken, csv, event.id)).status).toBe(409);
    expect(await prisma.candidate.count({ where: { eventId: event.id } })).toBe(0);
    await prisma.eventSelector.update({ where: { id: membership.id }, data: { targetCandidates: null } });
    const imported = await upload(adminToken, csv, event.id);
    const importResult = await imported.json();
    expect(importResult).toMatchObject({ inserted: 3, failed: 1, coverage: { unassignedCandidates: 0, missingRh: 0 } });
    const rows = await prisma.candidate.findMany({ where: { eventId: event.id }, include: { importBatch: true }, orderBy: { csvRowNumber: "asc" } });
    expect(rows.map((row) => row.sourceRowNumber)).toEqual([2, 5, 6]);
    expect(rows.every((row) => row.importBatch?.filename === "candidates.csv" && isUuid(row.id) && isUuid(row.importId))).toBe(true);
    const path = `/api/events/${event.id}`;
    expect((await managementGet(request(`${path}/configuration`, "GET", selectorToken), context(event.id))).status).toBe(403);
    const claimed = await pull(event.id, selectorToken);
    const defaultRead = await allCandidates(request(`${path}/candidates`, "GET", selectorToken), context(event.id));
    // No standard defaults: nothing is shared until columns of the imported CSV are chosen.
    expect((await defaultRead.json()).candidates[0]).toMatchObject({ email: "", bio: "", prenom: "", answers: [] });
    await expect((await managementGet(request(`${path}/configuration`, "GET", adminToken), context(event.id))).json()).resolves.toMatchObject({ fields: ["nom", "prenom", "email", "bio"] });
    expect((await configureEvent(request(path, "PATCH", adminToken, { permissions: { RH: ["prenom", "bio"], Technique: [] } }), context(event.id))).status).toBe(200);
    const granted = await allCandidates(request(`${path}/candidates`, "GET", selectorToken), context(event.id));
    // The CSV header grants the identity column read from it, and answers keep the file's column order.
    expect((await granted.json()).candidates[0]).toMatchObject({ email: "", nom: "", prenom: "One", answers: [{ column: "prenom", value: "One" }, { column: "bio", value: "Allowed answer" }] });
    expect((await configureEvent(request(path, "PATCH", adminToken, { permissions: { RH: ["bio"], Technique: [] } }), context(event.id))).status).toBe(200);
    const limited = await allCandidates(request(`${path}/candidates`, "GET", selectorToken), context(event.id));
    expect((await limited.json()).candidates[0]).toMatchObject({ email: "", nom: "", prenom: "", bio: "Allowed answer" });
    await configureEvent(request(path, "PATCH", adminToken, { permissions: { RH: [], Technique: [] } }), context(event.id));
    const denied = await allCandidates(request(`${path}/candidates`, "GET", selectorToken), context(event.id));
    expect((await denied.json()).candidates[0]).toMatchObject({ nom: "", prenom: "", email: "", bio: "", responses: {} });
    const decisions = await Promise.all(rows.slice(0, 2).map((row) => finalDecision(request(`/api/candidates/${row.id}/decision`, "PATCH", adminToken, { status: "accepted" }), { params: Promise.resolve({ candidateId: String(row.id) }) })));
    expect(decisions.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await prisma.candidate.count({ where: { eventId: event.id, finalStatus: "accepte" } })).toBe(1);
    expect((await selectorPatch(request(`${path}/selectors/${membership.id}`, "PATCH", adminToken, { targetCandidates: 10 }), { params: Promise.resolve({ id: String(event.id), selectorId: String(membership.id) }) })).status).toBe(200);
    const metrics = await managementGet(request(`${path}/configuration`, "GET", adminToken), context(event.id));
    expect((await metrics.json()).metrics).toMatchObject({ candidates: 3, assigned: 1, unassigned: 2, required: 3, remaining: 3, accepted: 1 });
    await evaluate(request("/api/evaluations", "POST", selectorToken, { candidateId: rows[0].id, leaseToken: claimed.leaseToken, decision: "accepter", comment: "Audited" }));
    const historyBefore = await prisma.evaluationHistory.count({ where: { evaluation: { assignment: { candidateId: rows[0].id } } } });
    expect(historyBefore).toBe(1);
    const closed = await closeEvent(request(`${path}/close`, "POST", adminToken), context(event.id));
    expect((await closed.json()).csvContent.split("\r\n")[0]).toBe('\uFEFF"Nom","Prénom","Email","Téléphone"');
    const remote = vi.spyOn(googleSheets, "writeSelectionTab").mockRejectedValueOnce(new Error("Temporary failure")).mockResolvedValue(undefined);
    try {
      expect((await sheetsExport(request(`${path}/export`, "POST", adminToken, {}), context(event.id))).status).toBe(502);
      const failed = await prisma.export.findFirstOrThrow({ where: { eventId: event.id, destination: "sheets" } });
      expect(failed.status).toBe("failed");
      expect((await sheetsExport(request(`${path}/export`, "POST", adminToken, { exportId: failed.id }), context(event.id))).status).toBe(200);
      expect((await sheetsExport(request(`${path}/export`, "POST", adminToken, { exportId: failed.id }), context(event.id))).status).toBe(200);
      expect(remote).toHaveBeenCalledTimes(2);
      expect(await prisma.export.count({ where: { eventId: event.id, destination: "sheets" } })).toBe(1);
      expect(remote.mock.calls[1][0].values[0]).toEqual(["Nom", "Prénom", "Email", "Téléphone"]);
      expect(remote.mock.calls[1][0].values).toHaveLength(2);
    } finally { remote.mockRestore(); }
    expect((await archiveEvent(request(path, "DELETE", adminToken), context(event.id))).status).toBe(200);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).archivedAt).not.toBeNull();
    expect(await prisma.evaluationHistory.count({ where: { evaluation: { assignment: { candidateId: rows[0].id } } } })).toBe(historyBefore);
  });

  it("caps final acceptances per group of a CSV column and feeds the selection sheet", async () => {
    const event = await prisma.event.create({ data: { name: `${prefix}-tracks`, quotaParticipants: 64, nbEvalRh: 1, nbEvalTechnique: 0 } });
    eventIds.push(event.id);
    await prisma.eventSelector.create({ data: { eventId: event.id, userId: selectorUserId, selectorType: "RH" } });
    const formation = "A quelle formation désirez-vous assister?";
    const csv = `Adresse e-mail,Nom,Prénom,"${formation} \n"\na@tracks.test,A,Ann,Agentic AI\nb@tracks.test,B,Bob,Agentic AI\nc@tracks.test,C,Cy,Web Back-end`;
    expect((await upload(adminToken, csv, event.id)).status).toBe(200);
    const path = `/api/events/${event.id}`;
    const management = await (await managementGet(request(`${path}/configuration`, "GET", adminToken), context(event.id))).json();
    expect(management.fields).toEqual(["Adresse e-mail", "Nom", "Prénom", formation]);
    expect(management.trackColumns.map((c: { column: string }) => c.column)).toEqual([formation]);
    expect((await configureEvent(request(path, "PATCH", adminToken, { trackField: formation, trackQuotas: { "Agentic AI": 1 } }), context(event.id))).status).toBe(200);

    const rows = await prisma.candidate.findMany({ where: { eventId: event.id }, orderBy: { csvRowNumber: "asc" } });
    const decide = (id: string, status: string) => finalDecision(request(`/api/candidates/${id}/decision`, "PATCH", adminToken, { status }), { params: Promise.resolve({ candidateId: id }) });
    // Two coordinators accepting at the same moment cannot overfill the group.
    const both = await Promise.all([decide(rows[0].id, "accepted"), decide(rows[1].id, "accepted")]);
    expect(both.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await both.find((response) => response.status === 409)!.json()).error).toMatch(/Agentic AI.*complet/);
    expect((await decide(rows[2].id, "accepted")).status).toBe(200); // a group without quota is only bound by the event maximum
    expect((await configureEvent(request(path, "PATCH", adminToken, { trackQuotas: { "Agentic AI": 0 } }), context(event.id))).status).toBe(409);

    expect((await rankingGet(request(`${path}/ranking`, "GET", selectorToken), context(event.id))).status).toBe(403);
    const ranking = await (await rankingGet(request(`${path}/ranking`, "GET", adminToken), context(event.id))).json();
    expect(ranking.accepted).toBe(2);
    expect(ranking.tracks).toEqual(expect.arrayContaining([
      { value: "Agentic AI", quota: 1, candidates: 2, accepted: 1 },
      { value: "Web Back-end", quota: null, candidates: 1, accepted: 1 },
    ]));
    expect(ranking.candidates.map((c: { name: string }) => c.name).sort()).toEqual(["Ann A", "Bob B", "Cy C"]);
  });

  it("serves authenticated JSON and multipart requests through Express", async () => {
    const app = express(); app.use("/api", await createApiRouter(resolve("src/app/api")));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing HTTP server address");
    const origin = `http://127.0.0.1:${address.port}`;
    try {
      expect((await fetch(`${origin}/api/users`)).status).toBe(401);
      const created = await fetch(`${origin}/api/events`, { method: "POST", headers: { cookie: `session=${adminToken}`, origin, "content-type": "application/json" }, body: JSON.stringify({ name: `${prefix}-express`, quotaParticipants: 5, nbEvalRh: 1, nbEvalTechnique: 0 }) });
      expect(created.status).toBe(201);
      const event = (await created.json()).event; eventIds.push(event.id);
      await prisma.eventSelector.create({ data: { eventId: event.id, userId: selectorUserId, selectorType: "RH" } });
      const crossOrigin = await fetch(`${origin}/api/events/${event.id}`, { method: "PATCH", headers: { cookie: `session=${adminToken}`, origin: "https://attacker.example", "content-type": "application/json" }, body: JSON.stringify({ name: "Denied" }) });
      expect(crossOrigin.status).toBe(403);
      const form = new FormData(); form.set("eventId", String(event.id)); form.set("file", new File(["nom,prenom,email\nExpress,Transport,express@example.test"], "http.csv", { type: "text/csv" }));
      const imported = await fetch(`${origin}/api/candidates/import`, { method: "POST", headers: { cookie: `session=${adminToken}`, origin }, body: form });
      expect(imported.status).toBe(200); expect((await imported.json()).inserted).toBe(1);
      const denied = await fetch(`${origin}/api/events/${event.id}/configuration`, { headers: { cookie: `session=${selectorToken}` } });
      expect(denied.status).toBe(403);
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  });

  it("imports every distinct row concurrently without preassigning the shared queue", async () => {
    const results = await Promise.all(
      [0, 1, 2].map((batch) =>
        upload(
          adminToken,
          "nom,prenom,email\n" +
            Array.from(
              { length: 300 },
              (_, i) => `Nom,Prenom,${prefix}-${batch}-${i}@example.com`,
            ).join("\n"),
        ),
      ),
    );
    const data = await Promise.all(results.map((r) => r.json()));
    expect(data.reduce((n, result) => n + result.inserted, 0)).toBe(900);
    expect(await prisma.candidate.count({ where: { eventId } })).toBe(900);
    expect(
      await prisma.assignment.count({ where: { eventSelectorId: selectorId } }),
    ).toBe(0);
    for (const result of data) {
      expect(result.failed).toBe(0);
      expect(result.skipped).toBe(0);
    }
  }, 120000);
  it("paginates the complete audit log without losing older actions", async () => {
    await prisma.log.createMany({ data: Array.from({ length: 60 }, () => ({ userId: adminId, action: "AUDIT_PAGINATION_FIXTURE" })) });
    const first = await logsGet(request("/api/logs", "GET", adminToken));
    const page = await first.json(); expect(page.logs).toHaveLength(50); expect(page.nextCursor).toBeTruthy();
    const second = await logsGet(request(`/api/logs?cursor=${page.nextCursor}`, "GET", adminToken));
    const older = await second.json(); expect(older.logs.length).toBeGreaterThan(0);
    expect(older.logs.some((row: { id: string }) => page.logs.some((recent: { id: string }) => recent.id === row.id))).toBe(false);
  });
  it("counts malformed rows and normalizes duplicates without crashing", async () => {
    const response = await upload(
      adminToken,
      `nom,prenom,email\nA,B,${prefix}-malformed@example.com,extra\nA,B,${prefix}-0-0@example.com`,
    );
    const result = await response.json();
    expect(result.failed).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.inserted).toBe(0);
  });
  it("all candidates includes undecided imports", async () => {
    const response = await listCandidates(
      request(
        `/api/events/${eventId}/candidates-paginated?status=all`,
        "GET",
        adminToken,
      ),
      context(eventId),
    );
    expect((await response.json()).totalMatching).toBe(900);
  });
  it("persists selector evaluations and history, rejects unassigned users, and preserves final decisions", async () => {
    const candidate = await prisma.candidate.findFirstOrThrow({
      where: { eventId }, orderBy: { csvRowNumber: "asc" },
    });
    const claimed = await pull(eventId, selectorToken);
    const path = "/api/evaluations";
    expect(
      (
        await evaluate(
          request(path, "POST", outsiderToken, {
            candidateId: candidate.id,
            decision: "accepter",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await evaluate(
          request(path, "POST", selectorToken, {
            candidateId: candidate.id,
            decision: "accepter",
            comment: "Persisted regression",
            leaseToken: claimed.leaseToken,
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await evaluate(
          request(path, "POST", selectorToken, {
            candidateId: candidate.id,
            decision: "rejeter",
            comment: "Edited regression",
          }),
        )
      ).status,
    ).toBe(200);
    const saved = await prisma.evaluation.findFirstOrThrow({
      where: {
        assignment: { candidateId: candidate.id, eventSelectorId: selectorId },
      },
      include: { history: true },
    });
    expect(saved.comment).toBe("Edited regression");
    expect(saved.history).toHaveLength(2);
    expect(
      (
        await prisma.candidate.findUniqueOrThrow({
          where: { id: candidate.id },
        })
      ).finalStatus,
    ).toBeNull();
  });
  it("round-trips all selector decisions and comments, then applies the administrator's final selection", async () => {
    const claimed = await pull(eventId, selectorToken);
    const candidate = await prisma.candidate.findUniqueOrThrow({ where: { id: claimed.candidateId } });
    const path = `/api/events/${eventId}/candidates`;
    for (const decision of ["accepter", "rejeter", "en_attente"] as const) {
      const saved = await evaluate(request("/api/evaluations", "POST", selectorToken, {
        candidateId: candidate.id, leaseToken: claimed.leaseToken, decision, comment: `Flow: ${decision}`,
      }));
      expect(saved.status).toBe(200);
      const response = await allCandidates(request(path, "GET", selectorToken), context(eventId));
      expect(response.status).toBe(200);
      const data = await response.json();
      const row = data.candidates.find((c: { id: string }) => c.id === candidate.id);
      expect(row.evaluations).toHaveLength(1);
      expect(row.evaluations[0]).toMatchObject({ decision, comment: `Flow: ${decision}`, selectorType: "RH" });
      expect(row.finalStatus).toBeNull();
    }
    const decisionPath = `/api/candidates/${candidate.id}/decision`;
    const candidateContext = { params: Promise.resolve({ candidateId: String(candidate.id) }) };
    expect((await finalDecision(request(decisionPath, "PATCH", selectorToken, { status: "accepted" }), candidateContext)).status).toBe(403);
    expect((await finalDecision(request(decisionPath, "PATCH", adminToken, { status: "accepted" }), candidateContext)).status).toBe(200);
    const accepted = await listCandidates(request(`/api/events/${eventId}/candidates-paginated?status=accepted`, "GET", adminToken), context(eventId));
    const acceptedData = await accepted.json();
    expect(acceptedData.items.some((row: { id: string; finalStatus: string }) => row.id === candidate.id && row.finalStatus === "accepte")).toBe(true);
    expect((await prisma.candidate.findUniqueOrThrow({ where: { id: candidate.id } })).finalStatus).toBe("accepte");
    await finalDecision(request(decisionPath, "PATCH", adminToken, { status: "none" }), candidateContext);
  });
  it("enforces candidate assignment and field visibility in server responses", async () => {
    const candidate = await prisma.candidate.findFirstOrThrow({
      where: { eventId }, orderBy: { csvRowNumber: "asc" },
    });
    expect(
      (
        await candidateGet(
          request(`/api/candidates/${candidate.id}`, "GET", outsiderToken),
          { params: Promise.resolve({ candidateId: String(candidate.id) }) },
        )
      ).status,
    ).toBe(404);
    await prisma.candidate.update({
      where: { id: candidate.id },
      data: {
        telephone: "secret",
        extraData: { bio: "allowed", cvUrl: "hidden" },
      },
    });
    await prisma.eventFieldVisibility.create({
      data: { eventId, selectorType: "RH", fieldName: "bio" },
    });
    const response = await candidateGet(
      request(`/api/candidates/${candidate.id}`, "GET", selectorToken),
      { params: Promise.resolve({ candidateId: String(candidate.id) }) },
    );
    const result = await response.json();
    expect(result.telephone).toBeNull();
    expect(result.email).toBeNull();
    expect(result.extraData).toEqual({ bio: "allowed" });
  });
  it("derives comment authors from the session", async () => {
    const response = await commentPost(
      request("/api/event-comments", "POST", selectorToken, {
        eventId,
        userId: adminId,
        comment: "Session author",
      }),
    );
    expect(response.status).toBe(201);
    expect((await response.json()).comment.userId).toBe(selectorUserId);
  });
  it("updates roles and creates a destination membership without moving original assignments", async () => {
    const response = await usersPatch(
      request("/api/users", "PATCH", adminToken, {
        id: selectorUserId,
        role: "Sélecteur Dev",
        event: `${prefix}-other`,
      }),
    );
    expect(response.status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: selectorUserId } }))
        .selectorType,
    ).toBe("Technique");
    const original = await prisma.eventSelector.findUniqueOrThrow({
      where: { id: selectorId },
      include: { assignments: { include: { candidate: true } } },
    });
    expect(original.eventId).toBe(eventId);
    expect(original.isActive).toBe(false);
    expect(
      original.assignments.every((a) => a.candidate.eventId === eventId),
    ).toBe(true);
    await prisma.user.update({
      where: { id: selectorUserId },
      data: { selectorType: "RH" },
    });
    await prisma.eventSelector.update({
      where: { id: selectorId },
      data: { isActive: true },
    });
  });
  it("deactivates selectors while retaining evaluations", async () => {
    const before = await prisma.evaluation.count({
      where: { assignment: { eventSelectorId: selectorId } },
    });
    expect(before).toBeGreaterThan(0);
    const response = await removeSelector(
      request(
        `/api/events/${eventId}/selectors/${selectorId}`,
        "DELETE",
        adminToken,
      ),
      {
        params: Promise.resolve({
          id: String(eventId),
          selectorId: String(selectorId),
        }),
      },
    );
    expect(response.status).toBe(200);
    expect(
      await prisma.evaluation.count({
        where: { assignment: { eventSelectorId: selectorId } },
      }),
    ).toBe(before);
    expect(
      (
        await prisma.eventSelector.findUniqueOrThrow({
          where: { id: selectorId },
        })
      ).isActive,
    ).toBe(false);
    const restored = await addSelector(
      request(`/api/events/${eventId}/selectors`, "POST", adminToken, {
        email: `${prefix}-selector@example.com`,
        selectorType: "RH",
        targetCandidates: 1000,
      }),
      context(eventId),
    );
    expect(restored.status).toBe(201);
    expect((await restored.json()).selector.assignedCount).toBe(2);
  }, 30000);
  it("closes idempotently, reports missing events, and rejects later imports/evaluations/decisions", async () => {
    expect(
      (
        await closeEvent(
          request("/api/events/00000000-0000-4000-8000-00007ffffd78/close", "POST", adminToken),
          context(testId(2147483000)),
        )
      ).status,
    ).toBe(404);
    const candidate = await prisma.candidate.findFirstOrThrow({
      where: { eventId }, orderBy: { csvRowNumber: "asc" },
    });
    await finalDecision(
      request(`/api/candidates/${candidate.id}/decision`, "PATCH", adminToken, {
        status: "accepted",
      }),
      { params: Promise.resolve({ candidateId: String(candidate.id) }) },
    );
    const first = await closeEvent(
      request(`/api/events/${eventId}/close`, "POST", adminToken),
      context(eventId),
    );
    expect(first.status).toBe(200);
    const original = await first.json();
    const second = await closeEvent(
      request(`/api/events/${eventId}/close`, "POST", adminToken),
      context(eventId),
    );
    expect((await second.json()).closedAt).toBe(original.closedAt);
    expect(
      (
        await upload(
          adminToken,
          `nom,prenom,email\nA,B,${prefix}-late@example.com`,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await evaluate(
          request("/api/evaluations", "POST", selectorToken, {
            candidateId: candidate.id,
            decision: "accepter",
          }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await finalDecision(
          request(
            `/api/candidates/${candidate.id}/decision`,
            "PATCH",
            adminToken,
            { status: "refused" },
          ),
          { params: Promise.resolve({ candidateId: String(candidate.id) }) },
        )
      ).status,
    ).toBe(409);
  }, 30000);
  it("history counts final candidate decisions, not selector votes", async () => {
    const response = await historyGet(
      request("/api/history", "GET", adminToken),
    );
    const rows = await response.json();
    const event = rows.find((row: { id: string }) => row.id === eventId);
    expect(event.acceptedCount).toBe(1);
    expect(event.rejectedCount).toBe(0);
    expect(event.satisfaction).toBeLessThanOrEqual(100);
  });
  it("normalizes mixed-case account emails and rejects duplicate casing", async () => {
    const body = {
      firstName: "Email",
      lastName: "Test",
      role: "Sélecteur RH",
      email: `${prefix}-CASE@EXAMPLE.COM`,
    };
    const response = await usersPost(
      request("/api/users", "POST", adminToken, body),
    );
    const result = await response.json();
    userIds.push(result.id);
    expect(response.status).toBe(201);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: result.id } })).email,
    ).toBe(body.email.toLowerCase());
    expect(
      (
        await usersPost(
          request("/api/users", "POST", adminToken, {
            ...body,
            email: body.email.toLowerCase(),
          }),
        )
      ).status,
    ).toBe(409);
  });
  it("never leaves candidates without evaluators during event setup", async () => {
    const people = await Promise.all(["rh1", "rh2", "rh3", "rh4", "tech1"].map((name) =>
      prisma.user.create({ data: { email: `${prefix}-flow-${name}@example.com`, selectorType: name.startsWith("rh") ? "RH" : "Technique" } })));
    userIds.push(...people.map((u) => u.id));
    const [rh1, rh2, rh3, rh4, tech1] = people;
    const create = (body: object) => createEvent(request("/api/events", "POST", adminToken, { name: `${prefix}-flow`, quotaParticipants: 10, ...body }));
    expect((await create({ nbEvalRh: 0, nbEvalTechnique: 0 })).status).toBe(400);
    const id = (await (await create({ nbEvalRh: 2, nbEvalTechnique: 1 })).json()).event.id as string;
    eventIds.push(id);

    const base = `/api/events/${id}`;
    const members = new Map<string, string>();
    const add = async (user: { id: string; email: string; selectorType: string | null }, targetCandidates?: number) => {
      const response = await addSelector(request(`${base}/selectors`, "POST", adminToken, { email: user.email, selectorType: user.selectorType, targetCandidates }), context(id));
      expect(response.status).toBe(201);
      members.set(user.id, (await response.json()).selector.id);
    };
    const params = (userId: string) => ({ params: Promise.resolve({ id: String(id), selectorId: String(members.get(userId)) }) });
    const capacity = (userId: string, targetCandidates: number | null) =>
      selectorPatch(request(`${base}/selectors/${members.get(userId)}`, "PATCH", adminToken, { targetCandidates }), params(userId));
    const remove = (userId: string) => removeSelector(request(`${base}/selectors/${members.get(userId)}`, "DELETE", adminToken), params(userId));
    const configure = (body: object) => configureEvent(request(base, "PATCH", adminToken, body), context(id));
    const csv = "nom,prenom,email\n" + Array.from({ length: 30 }, (_, i) => `N,P,${prefix}-flow-${i}@example.com`).join("\n");
    const loads = async () => Promise.all([...members.values()].map((eventSelectorId) => prisma.assignment.count({ where: { eventSelectorId } })));
    const metrics = async () => (await (await managementGet(request(`${base}/configuration`, "GET", adminToken), context(id))).json()).metrics;

    // Import is refused, atomically, until there are enough selectors and places.
    expect((await upload(adminToken, csv, id)).status).toBe(409);
    await add(rh1);
    expect((await prisma.eventSelector.findUniqueOrThrow({ where: { id: members.get(rh1.id) } })).targetCandidates).toBeNull();
    const tooFew = await upload(adminToken, csv, id);
    expect(tooFew.status).toBe(409);
    expect((await tooFew.json()).error).toContain("Ajoutez-en 1");
    await add(rh2, 20);
    await add(tech1);
    const tooSmall = await upload(adminToken, csv, id);
    expect(tooSmall.status).toBe(409);
    expect((await tooSmall.json()).error).toContain("capacités");
    expect(await prisma.candidate.count({ where: { eventId: id } })).toBe(0);
    expect((await capacity(rh2.id, null)).status).toBe(200);
    expect((await upload(adminToken, csv, id)).status).toBe(200);
    expect(await metrics()).toMatchObject({ candidates: 30, unassigned: 30, missingRh: 0, missingTechnique: 0 });

    // Adding a selector changes capacity without reserving any candidates.
    await add(rh3);
    expect(await loads()).toEqual([0, 0, 0, 0]);

    // Impossible requirements are refused and change nothing.
    expect((await configure({ nbEvalRh: 4 })).status).toBe(409);
    expect((await prisma.event.findUniqueOrThrow({ where: { id } })).nbEvalRh).toBe(2);
    expect(await loads()).toEqual([0, 0, 0, 0]);
    expect((await configure({ nbEvalRh: 0, nbEvalTechnique: 0 })).status).toBe(400);
    // Lowering then raising the requirement trims and refills before the selection starts.
    expect((await configure({ nbEvalRh: 1 })).status).toBe(200);
    expect(await prisma.assignment.count({ where: { eventSelector: { eventId: id, selectorType: "RH" } } })).toBe(0);
    expect((await configure({ nbEvalRh: 2 })).status).toBe(200);
    expect((await metrics()).missingRh).toBe(0);

    // The only technical selector cannot leave yet; capacity may shrink only if others can absorb it.
    expect((await remove(tech1.id)).status).toBe(409);
    expect((await capacity(rh1.id, 5)).status).toBe(200);
    expect((await capacity(rh2.id, 5)).status).toBe(409);
    expect((await metrics()).missingRh).toBe(0);

    // After the first evaluation: nothing is removed, and leaving is allowed with a warning.
    const token = await signSession({ userId: tech1.id, email: tech1.email, isSuperAdmin: false });
    const claimed = await pull(id, token);
    expect((await evaluate(request("/api/evaluations", "POST", token, { candidateId: claimed.candidateId, leaseToken: claimed.leaseToken, decision: "accepter" }))).status).toBe(200);
    expect((await capacity(rh3.id, 1)).status).toBe(409);
    const before = (await prisma.assignment.findMany({ where: { candidate: { eventId: id } }, select: { id: true } })).map((a) => a.id);
    await add(rh4);
    expect(await prisma.assignment.count({ where: { id: { in: before } } })).toBe(before.length);
    const left = await remove(tech1.id);
    expect(left.status).toBe(200);
    expect((await left.json()).warning).toContain("Technique");
  }, 60000);
  it("revokes a deactivated user even with a previously issued session", async () => {
    await prisma.user.update({
      where: { id: outsiderId },
      data: { isActive: false },
    });
    expect(
      (await usersGet(request("/api/users", "GET", outsiderToken))).status,
    ).toBe(401);
  });
});
