import { testId } from "./fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CloseEventModal } from "@/components/CloseEventModal";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("close event and export CSV", () => {
  it("never declares a JSON body it does not send", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ acceptedCount: 2, totalExported: 2, fileName: "acceptes.csv" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<CloseEventModal isOpen eventId={testId(7)} eventName="AUP6" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Clôturer & Exporter le CSV/ }));
    expect(await screen.findByText("Événement clôturé avec succès !")).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/events/00000000-0000-4000-8000-000000000007/close");
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("content-type")).toBeNull();
  });
});
