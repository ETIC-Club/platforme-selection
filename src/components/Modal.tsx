"use client";

import { useId, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/Dialog";
import styles from "./Modal.module.css";

/** Shared classes for popup content: fields, grids and footer buttons. */
export { styles as modalStyles };

interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  /** While true the popup cannot be dismissed (a request is running). */
  busy?: boolean;
  size?: "small" | "medium" | "large";
  closeOnBackdrop?: boolean;
  /** When provided, the popup is a <form> and footer submit buttons work. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  error?: ReactNode;
  footer?: ReactNode;
  bodyClassName?: string;
  children?: ReactNode;
}

/** The single look of every popup: header, close button, scrolling body, footer. */
export function Modal({ title, subtitle, onClose, busy = false, size = "medium", closeOnBackdrop = false, onSubmit, error, footer, bodyClassName = "", children }: ModalProps) {
  const titleId = useId();
  // Popups only open after user interaction, but never assume a DOM during server rendering.
  if (typeof document === "undefined") return null;

  const content = <>
    <header className={styles.header}>
      <h2 id={titleId}>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
      <button type="button" className={styles.close} onClick={onClose} disabled={busy} aria-label="Fermer">×</button>
    </header>
    <div className={`${styles.body} ${bodyClassName}`}>{children}</div>
    {(footer || error) && <footer className={styles.footer}>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {footer && <div className={styles.actions}>{footer}</div>}
    </footer>}
  </>;
  const panel = `${styles.modal} ${styles[size]}`;

  // The portal keeps page styles (e.g. `.container button`) from leaking into popups.
  return createPortal(
    <Dialog onDismiss={onClose} busy={busy} className={styles.overlay} aria-labelledby={titleId}
      onMouseDown={(event) => { if (closeOnBackdrop && !busy && event.target === event.currentTarget) onClose(); }}>
      {onSubmit ? <form className={panel} onSubmit={onSubmit}>{content}</form> : <div className={panel}>{content}</div>}
    </Dialog>,
    document.body,
  );
}
