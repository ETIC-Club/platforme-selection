import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EventConfigurationModal, type EventConfiguration } from "@/components/EventConfigurationModal";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const config = (status = "en_cours"): EventConfiguration => ({
  event: { name: "AUP5", description: "Brouillon", quotaParticipants: 20, nbEvalRh: 1, nbEvalTechnique: 2, googleSheetUrl: "", status },
  permissions: { RH: ["nom", "motivation"], Technique: ["nom", "competences"] },
  fields: ["nom", "motivation", "competences"],
});

function setup(status?: string, response: { ok: boolean; body: unknown } = { ok: true, body: {} }) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: response.ok, json: async () => response.body });
  vi.stubGlobal("fetch", fetchMock);
  const onSaved = vi.fn(), onClose = vi.fn();
  render(<EventConfigurationModal eventId={testId(7)} data={config(status)} onSaved={onSaved} onClose={onClose} />);
  return { fetchMock, onSaved, onClose };
}

describe("event configuration popup", () => {
  it("shows the current values and saves the corrections with a PATCH", async () => {
    const { fetchMock, onSaved } = setup();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((screen.getByLabelText("Nom de l’événement") as HTMLInputElement).value).toBe("AUP5");
    fireEvent.change(screen.getByLabelText("Nom de l’événement"), { target: { value: "AUP5 2027" } });
    fireEvent.change(screen.getByLabelText("Maximum de participants"), { target: { value: "35" } });
    fireEvent.change(screen.getByLabelText("Lien du Google Sheet initial"), { target: { value: " https://docs.google.com/spreadsheets/d/abc/edit " } });
    fireEvent.click(screen.getAllByLabelText("Motivation")[1]); // grant Motivation to Technique
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/events/00000000-0000-4000-8000-000000000007");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toMatchObject({
      name: "AUP5 2027", quotaParticipants: 35, nbEvalRh: 1, nbEvalTechnique: 2,
      googleSheetUrl: "https://docs.google.com/spreadsheets/d/abc/edit",
      permissions: { RH: ["nom", "motivation"], Technique: ["nom", "competences", "motivation"] },
    });
  });

  it("keeps the popup open and shows the server error when saving fails", async () => {
    const { onSaved } = setup("en_cours", { ok: false, body: { error: "Lien Google Sheet invalide." } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Lien Google Sheet invalide.");
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("is read-only for a closed event", () => {
    setup("termine");
    expect(screen.queryByRole("button", { name: "Enregistrer" })).toBeNull();
    // Disabled through the surrounding <fieldset>, which the :disabled pseudo-class reflects.
    expect(screen.getByLabelText("Nom de l’événement").matches(":disabled")).toBe(true);
  });

  it("closes with Escape and with Annuler without saving", () => {
    const { fetchMock, onClose } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
