import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SelectorCandidatesView } from "@/components/SelectorCandidatesView";
import { SelectorDashboardView } from "@/components/SelectorDashboardView";
import type { CandidateDetail } from "@/services/candidateService";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "4", name: "Selector", role: "SELECTOR_RH" } }) }));
const rows: CandidateDetail[] = [1, 2].map((id) => ({
  id, eventId: 1, prenom: `Candidate${id}`, nom: "Test", email: `c${id}@test.example`, telephone: "",
  education: "ESI", bio: "A real answer", cvUrl: "", githubUrl: "", competences: ["React"], projets: [], finalStatus: null, evaluations: [],
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const load = () => screen.findByRole("table", { name: "Candidatures attribuées" });
const action = (name: string) => screen.getAllByRole("button", { name })[0];
const rowAction = (name: string, candidate: string) => within(screen.getByRole("button", { name: `Sélectionner ${candidate} Test` }).closest("tr")!).getByRole("button", { name });

describe("selection workspace data flow", () => {
  it("exposes authorized documents and read-only decisions/history for closed events", async () => {
    const archived = structuredClone(rows[0]);
    archived.cvUrl = "https://example.test/cv.pdf";
    archived.githubUrl = "https://github.com/example";
    archived.evaluations = [{ id: 11, selectorName: "Selector", selectorType: "RH", decision: "accepter", comment: "Saved comment", evaluatedAt: "2026-11-22T10:00:00Z", history: [{ id: 1, previousDecision: "en_attente", newDecision: "accepter", previousComment: "Old note", newComment: "Saved comment", modifiedAt: "2026-11-22T10:00:00Z" }] }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [archived], eventStatus: "termine" }))));
    render(<SelectorCandidatesView eventId={1} eventName="Camp" mode="history" />);
    await load();
    expect(screen.getByRole("link", { name: "CV" }).getAttribute("href")).toBe(archived.cvUrl);
    expect(screen.getByRole("link", { name: "GitHub" }).getAttribute("href")).toBe(archived.githubUrl);
    expect((rowAction("Refuser", "Candidate1") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Commentaire pour Candidate1/) as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.getByText(/Old note/)).toBeTruthy();
  });
  it("saves the selected row and comment, excludes it after remount, and updates dashboard counts", async () => {
    let persisted = structuredClone(rows);
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const body = JSON.parse(String(options.body));
        const evaluation = { id: 11, selectorName: "Selector", selectorType: "RH" as const, ...body, evaluatedAt: "2026-11-22T10:00:00Z" };
        persisted = persisted.map((row) => row.id === body.candidateId ? { ...row, evaluations: [evaluation] } : row);
        return new Response(JSON.stringify({ success: true, evaluation }));
      }
      return new Response(JSON.stringify({ candidates: persisted }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    fireEvent.click(screen.getByRole("button", { name: "Sélectionner Candidate2 Test" }));
    fireEvent.change(screen.getByLabelText(/Commentaire pour Candidate2/), { target: { value: "Strong motivation" } });
    fireEvent.click(rowAction("Accepter", "Candidate2"));
    await screen.findByText(/Acceptée · Décision enregistrée/);
    expect(JSON.parse(fetchMock.mock.calls.find((call) => call[1]?.method === "POST")![1]!.body as string)).toEqual({ candidateId: 2, decision: "accepter", comment: "Strong motivation" });
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
    expect(screen.getByLabelText(/Commentaire pour Candidate1/)).toBeTruthy();
    expect(persisted[1].evaluations[0].comment).toBe("Strong motivation");
    view.unmount();
    const remount = render(<SelectorCandidatesView eventId={1} eventName="Camp" initialCandidateId={2} />);
    await load();
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
    expect(screen.getByLabelText(/Commentaire pour Candidate1/)).toBeTruthy();
    remount.unmount();
    render(<SelectorDashboardView eventId={1} eventName="Camp" candidates={persisted} />);
    expect(screen.getByText(/Acceptées/).textContent).toBe("Acceptées : 1");
  });

  it("keeps the candidate and unsaved comment after a server rejection", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST"
      ? new Response(JSON.stringify({ error: "Cet événement est clôturé." }), { status: 409 })
      : new Response(JSON.stringify({ candidates: rows }))));
    render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    fireEvent.change(screen.getByLabelText(/Commentaire pour Candidate1/), { target: { value: "Keep my note" } });
    fireEvent.click(action("Refuser"));
    await screen.findByRole("alert");
    expect((screen.getByLabelText(/Commentaire pour Candidate1/) as HTMLTextAreaElement).value).toBe("Keep my note");
    expect(screen.queryByText(/Décision enregistrée/)).toBeNull();
    expect(action("Refuser").getAttribute("aria-pressed")).toBe("false");
  });

  it("applies a row's decision to that candidate without first selecting it", async () => {
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST"
      ? new Response(JSON.stringify({ evaluation: { id: 22, decision: "rejeter", comment: "", evaluatedAt: "2026-11-22T10:00:00Z" } }))
      : new Response(JSON.stringify({ candidates: rows })));
    vi.stubGlobal("fetch", fetchMock);
    render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    fireEvent.change(screen.getByLabelText(/Commentaire pour Candidate1/), { target: { value: "Only for candidate 1" } });
    fireEvent.click(rowAction("Refuser", "Candidate2"));
    await screen.findByText(/Refusée · Décision enregistrée/);
    expect(JSON.parse(fetchMock.mock.calls.find((call) => call[1]?.method === "POST")![1]!.body as string)).toEqual({ candidateId: 2, decision: "rejeter", comment: "" });
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
    expect(rowAction("Refuser", "Candidate1").getAttribute("aria-pressed")).toBe("false");
  });

  it("filters rows and never submits a candidate hidden by search", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: rows }))));
    render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    fireEvent.change(screen.getByLabelText("Rechercher une candidature"), { target: { value: "Candidate2" } });
    expect(within(screen.getByRole("table")).queryByText("Candidate1 Test")).toBeNull();
    expect(screen.getByLabelText(/Commentaire pour Candidate2/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Rechercher une candidature"), { target: { value: "No match" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull());
  });

  it.each(["Accepter", "Refuser", "En attente"])("removes a saved %s decision, advances, and completes the queue", async (button) => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST"
      ? new Response(JSON.stringify({ success: true }))
      : new Response(JSON.stringify({ candidates: rows }))));
    render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    fireEvent.click(rowAction(button, "Candidate1"));
    await screen.findByText(/Décision enregistrée/);
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate1 Test" })).toBeNull();
    expect(screen.getByLabelText(/Commentaire pour Candidate2/)).toBeTruthy();
    fireEvent.click(rowAction(button, "Candidate2"));
    await screen.findByText("Toutes vos candidatures ont été évaluées.");
    expect(screen.queryByRole("button", { name: "Accepter" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Commentaire/ })).toBeNull();
  });

  it("excludes this selector's completed decisions while retaining another track's evaluations", async () => {
    const completed = structuredClone(rows);
    completed[0].evaluations = [{ id: 1, selectorName: "Tech", selectorType: "Technique", decision: "accepter", comment: "", evaluatedAt: "" }];
    completed[1].evaluations = [{ id: 2, selectorName: "RH", selectorType: "RH", decision: "en_attente", comment: "", evaluatedAt: "" }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: completed }))));
    render(<SelectorCandidatesView eventId={1} eventName="Camp" />);
    await load();
    expect(screen.getByRole("button", { name: "Sélectionner Candidate1 Test" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sélectionner Candidate2 Test" })).toBeNull();
  });
});
