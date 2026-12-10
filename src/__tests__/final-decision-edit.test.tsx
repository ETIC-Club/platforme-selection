import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CandidateList } from "@/components/candidates/CandidateList";
import type { CandidateListItem } from "@/lib/candidates";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events/00000000-0000-4000-8000-000000000001/candidatures/decisions",
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const accepted: CandidateListItem = {
  id: testId(42), fullName: "Amel Benali", email: "amel@aup5.test", extraLine: null,
  finalStatus: "accepte", evaluationsCompleted: 2, evaluationsRequired: 2, commentCount: 0,
};
const list = (showDecisionControl: boolean) => (
  <CandidateList eventId={testId(1)} status="all" initialItems={[accepted]} initialNextCursor={null} initialTotal={1}
    layoutMode="decision-status" showDecisionControl={showDecisionControl} />
);

describe("final decision on the « Décisions finales » page", () => {
  it("lets an admin change an already accepted candidate", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: testId(42), finalStatus: "refuse" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(list(true));
    const select = screen.getByRole("combobox", { name: "Décision finale pour Amel Benali" }) as HTMLSelectElement;
    expect(select.value).toBe("accepted");
    fireEvent.change(select, { target: { value: "refused" } });
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Décision finale pour Amel Benali" }) as HTMLSelectElement).value).toBe("refused"));
    expect(fetchMock).toHaveBeenCalledWith("/api/candidates/00000000-0000-4000-8000-00000000002a/decision", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "refused" }) }));
  });

  it("shows the server refusal (e.g. quota reached) and keeps the previous decision", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "Le nombre maximum de participants est atteint." }) }));
    render(list(true));
    fireEvent.change(screen.getByRole("combobox", { name: "Décision finale pour Amel Benali" }), { target: { value: "pending" } });
    expect((await screen.findByRole("alert")).textContent).toContain("maximum de participants");
    expect((screen.getByRole("combobox", { name: "Décision finale pour Amel Benali" }) as HTMLSelectElement).value).toBe("accepted");
  });

  it("stays read-only (badge only) for non-admin viewers", () => {
    render(list(false));
    expect(screen.queryByRole("combobox", { name: /Décision finale pour/ })).toBeNull();
    expect(screen.getByText(/Acceptée/)).toBeTruthy();
  });
});
