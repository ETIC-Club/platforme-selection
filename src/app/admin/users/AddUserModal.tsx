"use client";

import { Dialog } from "@/components/Dialog";

import { useEffect, useState } from "react";
import styles from "./AddUserModal.module.css";

type AddUserModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onUserAdded: () => Promise<void>;
};

type Event = {
  id: number;
  name: string;
};

const roles = ["Admin", "Sélecteur RH", "Sélecteur Dev"];

function AddUserModalForm({ isOpen, onClose, onUserAdded }: AddUserModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [event, setEvent] = useState("");

  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const loadEvents = async () => {
      try {
        setEventsLoading(true);

        const response = await fetch("/api/events");

        if (!response.ok) {
          throw new Error("Unable to load events.");
        }

        const data = await response.json();
        setEvents(data.events);
      } catch (error) {
        console.error("Error loading events:", error);
        setEvents([]);
      } finally {
        setEventsLoading(false);
      }
    };

    loadEvents();
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (!firstName.trim()) {
      setError("Veuillez entrer le prénom.");
      return;
    }

    if (!lastName.trim()) {
      setError("Veuillez entrer le nom.");
      return;
    }

    if (!email.trim()) {
      setError("Veuillez entrer l'adresse e-mail.");
      return;
    }

    if (!role) {
      setError("Veuillez sélectionner un rôle.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          role,
          event,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible d'ajouter l'utilisateur.");
        return;
      }

      await onUserAdded();

      setFirstName("");
      setLastName("");
      setEmail("");
      setRole("");
      setEvent("");

      onClose();
    } catch {
      setError("Une erreur est survenue lors de l'ajout de l'utilisateur.");
    } finally { setPending(false); }
  };

  return (
    <Dialog onDismiss={onClose} busy={pending} aria-label="Ajouter un utilisateur"
      className={`${styles.overlay} ${
        isOpen ? styles.overlayOpen : styles.overlayClosing
      }`}
      onMouseDown={onClose}
    >
      <div
        className={`${styles.modal} ${
          isOpen ? styles.modalOpen : styles.modalClosing
        }`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          disabled={pending}
          aria-label="Fermer"
        >
          ×
        </button>

        <h2>Ajouter un utilisateur</h2>

        <form onSubmit={handleSubmit}>
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="firstName">Prénom</label>

              <input required disabled={pending}
                id="firstName"
                type="text"
                placeholder="Entrez votre prénom"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="lastName">Nom</label>

              <input required disabled={pending}
                id="lastName"
                type="text"
                placeholder="Entrez le nom"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="email">Adresse e-mail</label>

            <div className={styles.inputWithIcon}>
              <span>✉</span>

              <input required disabled={pending}
                id="email"
                type="email"
                placeholder="nom@exemple.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="role">Rôle</label>
            <select id="role" value={role} disabled={pending} required onChange={(e) => { setRole(e.target.value); if (e.target.value === "Admin") setEvent(""); }}>
              <option value="" disabled>Sélectionnez un rôle</option>
              {roles.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>

          {(role === "Sélecteur RH" || role === "Sélecteur Dev") && <div className={styles.field}>
            <label htmlFor="event">Événement du sélecteur (optionnel)</label>
            <select id="event" value={event} disabled={pending || eventsLoading} onChange={(e) => setEvent(e.target.value)}>
              <option value="">{eventsLoading ? "Chargement…" : "Aucun événement"}</option>
              {events.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
            </select>
          </div>}
          {error && <p role="alert" className={styles.errorMessage}>{error}</p>}

          <button type="submit" disabled={pending} className={styles.submitButton}>
            {pending ? "Enregistrement…" : "Ajouter l’utilisateur"}
          </button>
        </form>
      </div>
    </Dialog>
  );
}
export default function AddUserModal(props: AddUserModalProps) {
  return props.isOpen ? <AddUserModalForm {...props} /> : null;
}
