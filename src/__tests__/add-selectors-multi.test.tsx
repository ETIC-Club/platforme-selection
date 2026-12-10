import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddSelectorModal } from "@/components/AddSelectorModal";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const users = [
  { id: testId(1), name: "Nadia Bouras", email: "nadia@demo.dz", role: "Sélecteur RH", roleType: "selector_rh" },
  { id: testId(2), name: "Amine Rezig", email: "amine@demo.dz", role: "Sélecteur Dev", roleType: "selector_dev" },
  { id: testId(3), name: "Lydia Ferhat", email: "lydia@demo.dz", role: "Sélecteur Dev", roleType: "selector_dev" },
  { id: testId(9), name: "Chef Admin", email: "admin@demo.dz", role: "Admin", roleType: "admin" },
];

// `failFor` lists emails whose POST is refused by the server.
function setup(failFor: string[] = []) {
  const posts: Array<Record<string, unknown>> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/users") return { ok: true, status: 200, json: async () => users };
    const body = JSON.parse(String(init?.body));
    posts.push(body);
    if (failFor.includes(body.email as string)) return { ok: false, status: 409, json: async () => ({ error: "Sélecteur déjà actif." }) };
    return { ok: true, status: 201, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  const onSelectorAdded = vi.fn(), onClose = vi.fn();
  render(<AddSelectorModal eventId={testId(5)} onSelectorAdded={onSelectorAdded} onClose={onClose} />);
  return { posts, onSelectorAdded, onClose };
}

async function pick(name: string) {
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

describe("adding several selectors at once", () => {
  it("keeps the search usable after a pick and adds everyone with one submit", async () => {
    const { posts, onSelectorAdded, onClose } = setup();
    await pick("Nadia");
    // The search box is still enabled and the picked user is no longer suggested.
    expect((screen.getByRole("combobox") as HTMLInputElement).disabled).toBe(false);
    await pick("Amine");
    expect(screen.queryByRole("option", { name: /Nadia|Amine/ })).toBeNull();
    expect(screen.getByText("2 sélecteurs sélectionnés")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 sélecteurs" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(posts.map((p) => [p.email, p.selectorType])).toEqual([["nadia@demo.dz", "RH"], ["amine@demo.dz", "Technique"]]);
    expect(onSelectorAdded).toHaveBeenCalledWith(2);
  });

  it("lets the admin remove one pick before submitting", async () => {
    const { posts, onClose } = setup();
    await pick("Nadia");
    await pick("Amine");
    fireEvent.click(screen.getByRole("button", { name: "Retirer Nadia Bouras" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter Amine Rezig" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(posts.map((p) => p.email)).toEqual(["amine@demo.dz"]);
  });

  it("selects every matching result in one click (admins excluded)", async () => {
    const { posts, onClose } = setup();
    await screen.findByRole("button", { name: "DEV" });
    fireEvent.click(screen.getByRole("button", { name: "DEV" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sélectionner tous les résultats (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 sélecteurs" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(posts.map((p) => p.email).sort()).toEqual(["amine@demo.dz", "lydia@demo.dz"]);
  });

  it("keeps going after a failure, reports it, and keeps only the failed user to retry", async () => {
    const { posts, onSelectorAdded, onClose } = setup(["amine@demo.dz"]);
    await pick("Amine");
    await pick("Lydia");
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 sélecteurs" }));
    const alert = await screen.findByRole("alert");
    expect(posts).toHaveLength(2); // Lydia was still attempted after Amine failed
    expect(alert.textContent).toContain("1 sélecteur ajouté");
    expect(alert.textContent).toContain("Amine Rezig : Sélecteur déjà actif.");
    expect(onSelectorAdded).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("1 sélecteur sélectionné")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retirer Amine Rezig" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retirer Lydia Ferhat" })).toBeNull();
  });
});
