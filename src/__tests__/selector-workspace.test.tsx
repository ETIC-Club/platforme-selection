import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SelectorCandidatesView } from "@/components/SelectorCandidatesView";
import { SelectorDashboardView } from "@/components/SelectorDashboardView";
import type { CandidateDetail } from "@/services/candidateService";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "4", name: "Selector", role: "SELECTOR_RH" } }) }));
const rows: CandidateDetail[] = [1, 2].map((id) => ({
  id: testId(id), eventId: testId(1), prenom: `Candidate${id}`, nom: "Test", email: `c${id}@test.example`, telephone: "",
  education: "ESI", bio: "A real answer", cvUrl: "", githubUrl: "", competences: ["React"], projets: [], finalStatus: null, evaluations: [],
  answers: [{ column: "Établissement", value: "ESI" }, { column: "Réponse technique", value: "A real answer" }],
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const load = () => screen.findByRole("table", { name: "Candidatures attribuées" });
const action = (name: string) => screen.getAllByRole("button", { name })[0];
const rowAction = (name: string, candidate: string) => within(screen.getByRole("button", { name: `Sélectionner ${candidate} Test` }).closest("tr")!).getByRole("button", { name });

describe("selection workspace data flow", () => {
  it("exposes authorized documents and read-only decisions/history for closed events", async () => {
    const archived = structuredClone(rows[0]);
    archived.answers = [...archived.answers, { column: "CV", value: "https://example.test/cv.pdf" }, { column: "Lien GitHub", value: "https://github.com/example" }];
    archived.evaluations = [{ id: testId(11), selectorName: "Selector", selectorType: "RH", decision: "accepter", comment: "Saved comment", evaluatedAt: "2026-11-22T10:00:00Z", history: [{ id: testId(1), previousDecision: "en_attente", newDecision: "accepter", previousComment: "Old note", newComment: "Saved comment", modifiedAt: "2026-11-22T10:00:00Z" }] }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [archived], eventStatus: "termine" }))));
    render(<SelectorCandidatesView eventId={testId(1)} eventName="Camp" mode="history" />);
    await load();
    // Columns and links come from the CSV headers the selector may see.
    expect(screen.getByRole("columnheader", { name: "Lien GitHub" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ouvrir CV" }).getAttribute("href")).toBe("https://example.test/cv.pdf");
    expect(screen.getByRole("link", { name: "Ouvrir Lien GitHub" }).getAttribute("href")).toBe("https://github.com/example");
    expect((rowAction("Refuser", "Candidate1") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Commentaire pour Candidate1/) as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.getByText(/Old note/)).toBeTruthy();
  });
  it.each(["Accepter", "Refuser", "En attente"])("saves %s with its reservation and immediately pulls the next candidate", async (button) => {
    let next = 0;
    const fetchMock = vi.fn(async (url: string, _options?: RequestInit) => {
      void _options;
      if (url.endsWith("/queue")) {
        const candidate = rows[next++] ?? null;
        return new Response(JSON.stringify({ candidate, leaseToken: candidate ? `lease-${candidate.id}` : null, reason: candidate ? null : "empty" }));
      }
      return new Response(JSON.stringify({ success: true }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SelectorCandidatesView eventId={testId(1)} eventName="Camp" />);
    await screen.findByLabelText(/Commentaire pour Candidate1/);
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Commentaire pour Candidate1/), { target: { value: "My review" } });
    fireEvent.click(rowAction(button, "Candidate1"));
    await screen.findByLabelText(/Commentaire pour Candidate2/);
    const body = JSON.parse(fetchMock.mock.calls.find(([url]) => url === "/api/evaluations")![1]!.body as string);
    expect(body).toMatchObject({ candidateId: testId(1), leaseToken: `lease-${testId(1)}`, comment: "My review" });
    expect(body.decision).toBe({ Accepter: "accepter", Refuser: "rejeter", "En attente": "en_attente" }[button]);
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate1 Test" })).toBeNull();
    fireEvent.click(rowAction(button, "Candidate2"));
    await screen.findByText(/Aucune candidature disponible/);
    expect(screen.queryByRole("textbox", { name: /Commentaire/ })).toBeNull();
  });

  it("retains an unsaved comment and disables stale decisions after lease expiry", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/queue")
      ? new Response(JSON.stringify({ candidate: rows[0], leaseToken: "lease-1" }))
      : new Response(JSON.stringify({ error: "Réservation expirée." }), { status: 409 })));
    render(<SelectorCandidatesView eventId={testId(1)} eventName="Camp" />);
    await screen.findByLabelText(/Commentaire pour Candidate1/);
    fireEvent.change(screen.getByLabelText(/Commentaire pour Candidate1/), { target: { value: "Keep my note" } });
    fireEvent.click(action("Refuser"));
    await screen.findByRole("alert");
    expect((screen.getByLabelText(/Commentaire pour Candidate1/) as HTMLTextAreaElement).value).toBe("Keep my note");
    expect((action("Refuser") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Reprendre la sélection" })).toBeTruthy();
    expect(screen.queryByText(/Décision enregistrée/)).toBeNull();
  });

  it("retries the empty shared queue and renews an active reservation", async () => {
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "PATCH") return new Response(JSON.stringify({ leaseExpiresAt: "2099-01-01" }));
      return new Response(JSON.stringify({ candidate: null, reason: "empty" }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const intervals = vi.spyOn(window, "setInterval");
    render(<SelectorCandidatesView eventId={testId(1)} eventName="Camp" />);
    await screen.findByText(/Aucune candidature disponible/);
    {
      fetchMock.mockImplementation(async (_url: string, options?: RequestInit) => new Response(JSON.stringify(options?.method === "PATCH" ? {} : { candidate: rows[0], leaseToken: "new-lease" })));
      await act(async () => { await (intervals.mock.calls.at(-1)![0] as () => Promise<void>)(); });
      expect(screen.getByLabelText(/Commentaire pour Candidate1/)).toBeTruthy();
      await act(async () => { for (let i = 0; i < 3; i++) await (intervals.mock.calls.at(-1)![0] as () => Promise<void>)(); });
      expect(fetchMock.mock.calls.some(([, options]) => options?.method === "PATCH" && JSON.parse(String(options.body)).leaseToken === "new-lease")).toBe(true);
    }
  });

  it("displays persisted pending decisions in history and dashboard counts", async () => {
    const persisted = structuredClone(rows);
    persisted[0].evaluations = [{ id: testId(2), selectorName: "RH", selectorType: "RH", decision: "en_attente", comment: "Saved", evaluatedAt: "" }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: persisted }))));
    const view = render(<SelectorCandidatesView eventId={testId(1)} eventName="Camp" mode="history" />);
    await screen.findByLabelText(/Commentaire pour Candidate1/);
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
    view.unmount();
    render(<SelectorDashboardView eventId={testId(1)} eventName="Camp" candidates={persisted} />);
    expect(screen.getByText(/En attente :/).textContent).toBe("En attente : 1");
  });
});
