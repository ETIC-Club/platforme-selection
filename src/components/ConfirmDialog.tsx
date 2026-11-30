"use client";

import type { ReactNode } from "react";
import { Modal, modalStyles } from "@/components/Modal";

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** In-app confirmation for destructive actions (replaces window.confirm). */
export function ConfirmDialog({ title, confirmLabel, busyLabel, busy = false, error, onConfirm, onClose, children }: ConfirmDialogProps) {
  return (
    <Modal title={title} size="small" onClose={onClose} busy={busy} closeOnBackdrop error={error}
      footer={<>
        <button type="button" className={modalStyles.secondary} onClick={onClose} disabled={busy}>Annuler</button>
        <button type="button" className={modalStyles.danger} onClick={onConfirm} disabled={busy}>{busy ? busyLabel ?? confirmLabel : confirmLabel}</button>
      </>}>
      {children}
    </Modal>
  );
}
