import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "1", role: "SUPER_ADMIN" } }) }));
vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({
    children,
  }: {
    children: (props: { searchQuery: string; role: string }) => ReactNode;
  }) => children({ searchQuery: "", role: "SUPER_ADMIN" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events/00000000-0000-4000-8000-000000000001/candidatures",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/CustomDropdown", () => ({
  default: ({
    value,
    onChange,
    options,
  }: {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
  }) => (
    <select
      aria-label="Decision"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="none">Select decision</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
import { CandidateProfile } from "@/components/candidates/CandidateProfile";
import { CandidateList } from "@/components/candidates/CandidateList";
afterEach(() => {
  vi.unstubAllGlobals();
});
const candidate = {
  id: testId(1),
  eventId: testId(1),
  fullName: "Test Candidate",
  nom: "Candidate",
  prenom: "Test",
  email: "test@example.com",
  telephone: null,
  createdAt: "2026-11-22T00:00:00Z",
  finalStatus: null,
  evaluations: [],
  answers: [],
  extraData: {
    education: "ESI",
    competences: ["React", "SQL"],
    cvUrl: "https://example.com/cv",
    githubUrl: "https://github.com/test",
    projets: [
      {
        title: "Real Project",
        description: "Real description",
        tags: ["React"],
      },
    ],
  },
};
describe("candidate UI regressions", () => {
  it("renders canonical imported skills, links, education and project objects", () => {
    render(<CandidateProfile candidate={candidate} eventId={testId(1)} />);
    expect(screen.getByText("ESI")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /compétences/i }));
    expect(screen.getByText("React")).toBeTruthy();
    expect(screen.getByText("SQL")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /liens/i }));
    expect(
      screen.getByRole("link", { name: /Voir le CV/ }).getAttribute("href"),
    ).toBe("https://example.com/cv");
    expect(
      screen.getByRole("link", { name: /Voir le Github/ }).getAttribute("href"),
    ).toBe("https://github.com/test");
    fireEvent.click(screen.getByRole("button", { name: /projets/i }));
    expect(screen.getByText("Real Project — Real description")).toBeTruthy();
    expect(screen.queryByText("[object Object]")).toBeNull();
  });
  it("keeps the candidate visible and reports a failed decision request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "Event is closed" }), {
          status: 409,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CandidateList
        eventId={testId(1)}
        status="none"
        initialItems={[
          {
            id: testId(41),
            fullName: "Unchanged Candidate",
            email: null,
            extraLine: null,
            finalStatus: null,
            evaluationsCompleted: 0,
            evaluationsRequired: 1,
            commentCount: 0,
          },
        ]}
        initialNextCursor={null}
        initialTotal={1}
        showDecisionControl
      />,
    );
    fireEvent.change(screen.getByLabelText("Decision"), {
      target: { value: "accepted" },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Event is closed"),
    );
    expect(screen.getByText("Unchanged Candidate")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

it("keeps the final user's action menu outside the clipped table and supports Escape", async () => {
  const { default: UsersPage } = await import("@/app/users/page");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ id: testId(101), name: "UI Audit Person", email: "audit@example.test", role: "Sélecteur RH", roleType: "selector_rh", events: 2, candidates: 7 }]))));
  const view = render(<UsersPage />);
  const triggers = await screen.findAllByRole("button", { name: "Actions pour UI Audit Person" });
  fireEvent.click(triggers[0]);
  const menu = screen.getByRole("menu", { name: "Actions pour UI Audit Person" });
  expect(menu.closest("table")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Détails" }));
  fireEvent.keyDown(document, { key: "ArrowDown" });
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Modifier" }));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(triggers[0]);
  view.unmount();
});
