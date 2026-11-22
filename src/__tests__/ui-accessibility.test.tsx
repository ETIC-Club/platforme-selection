import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@/components/Dialog";
import CustomDropdown from "@/components/CustomDropdown";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("dialog keyboard behavior", () => {
  it("keeps Tab inside the dialog, closes on Escape, and restores focus", () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const trigger = document.createElement("button");
    document.body.append(trigger); trigger.focus();
    const dismiss = vi.fn();
    const view = render(<Dialog onDismiss={dismiss} aria-label="Test"><input aria-label="Nom" /><button>Terminer</button></Dialog>);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nom" }));
    screen.getByRole("button", { name: "Terminer" }).focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nom" }));
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Terminer" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dismiss).toHaveBeenCalledOnce();
    view.unmount(); expect(document.activeElement).toBe(trigger); trigger.remove();
  });
  it("does not dismiss a dialog while a request is being saved", () => {
    const dismiss = vi.fn();
    render(<Dialog busy onDismiss={dismiss} aria-label="Enregistrement"><button>Fermer</button></Dialog>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dismiss).not.toHaveBeenCalled();
  });
});

it("exposes a labelled native decision selector and sends the selected value", () => {
  const change = vi.fn();
  render(<CustomDropdown ariaLabel="Décision finale" value="pending" onChange={change} options={[{ value: "pending", label: "En attente" }, { value: "accepted", label: "Acceptée" }]} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Décision finale" }), { target: { value: "accepted" } });
  expect(change).toHaveBeenCalledWith("accepted");
});
