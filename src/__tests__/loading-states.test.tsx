import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { CandidateList } from "@/components/candidates/CandidateList";
import { EventNameProvider, useEventName } from "@/components/EventNameProvider";
import UsersPage from "@/app/users/page";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: (props: { searchQuery: string; role: string }) => ReactNode }) => children({ searchQuery: "", role: "SUPER_ADMIN" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events/00000000-0000-4000-8000-000000000001/candidatures",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const never = () => vi.fn(() => new Promise<Response>(() => {}));

describe("loading states", () => {
  it("shows a skeleton, not an empty result, while users are loading", () => {
    vi.stubGlobal("fetch", never());
    render(<UsersPage />);
    expect(screen.getAllByText("Chargement des utilisateurs…").length).toBeGreaterThan(0);
    expect(screen.queryByText("Aucun utilisateur trouvé.")).toBeNull();
  });

  it("hides the previous filter's candidates while the new ones load", () => {
    vi.stubGlobal("fetch", never());
    render(<CandidateList eventId={testId(1)} status="all" showStatusSwitch initialNextCursor={null} initialTotal={1} autoFetch={false}
      initialItems={[{ id: testId(1), fullName: "Ancien Résultat", email: null, extraLine: null, finalStatus: null, evaluationsCompleted: 0, evaluationsRequired: 1, commentCount: 0 }]} />);
    expect(screen.getByText("Ancien Résultat")).toBeTruthy();
    cleanup();
    render(<CandidateList eventId={testId(1)} status="all" showStatusSwitch initialNextCursor={null} initialTotal={0} autoFetch initialItems={[]} />);
    expect(screen.getByText("Chargement des candidatures…")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "accepted" } });
    expect(screen.getByRole("status").textContent).toContain("Chargement des candidatures…");
    expect(screen.queryByText("No candidates match your search.")).toBeNull();
  });

  it("gives event pages the real name on their very first render", () => {
    const Title = () => <h1>{useEventName()}</h1>;
    render(<EventNameProvider name="AUP5"><Title /></EventNameProvider>);
    expect(screen.getByRole("heading").textContent).toBe("AUP5");
  });
});
