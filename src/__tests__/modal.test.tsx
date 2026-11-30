import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Modal } from "@/components/Modal";
import { ConfirmDialog } from "@/components/ConfirmDialog";

afterEach(cleanup);

describe("shared popup shell", () => {
  it("renders on <body>, so styles of the surrounding page cannot restyle it", () => {
    const { container } = render(<section><Modal title="Titre" onClose={vi.fn()}>Contenu</Modal></section>);
    const dialog = screen.getByRole("dialog", { name: "Titre" });
    expect(container.contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
  });

  it("closes from the close button, and from the backdrop only when allowed", () => {
    const close = vi.fn();
    const view = render(<Modal title="A" onClose={close}>x</Modal>);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(close).toHaveBeenCalledTimes(1);
    view.rerender(<Modal title="A" onClose={close} closeOnBackdrop>x</Modal>);
    fireEvent.mouseDown(screen.getByText("x"));
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("cannot be dismissed while busy", () => {
    const close = vi.fn();
    render(<Modal title="A" onClose={close} busy closeOnBackdrop>x</Modal>);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect((screen.getByRole("button", { name: "Fermer" }) as HTMLButtonElement).disabled).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it("asks for confirmation before a destructive action and shows its error", () => {
    const confirm = vi.fn(), close = vi.fn();
    render(<ConfirmDialog title="Désactiver" confirmLabel="Confirmer" error="Refusé." onConfirm={confirm} onClose={close}>Sûr ?</ConfirmDialog>);
    expect(screen.getByRole("alert").textContent).toBe("Refusé.");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(confirm).toHaveBeenCalledOnce();
  });
});
