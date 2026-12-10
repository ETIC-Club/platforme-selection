"use client";

import { Modal, modalStyles as modal } from "@/components/Modal";

import { useEffect, useState } from "react";

type AddUserModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onUserAdded: () => Promise<void>;
};

type Event = {
  id: string;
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
    <Modal title="Ajouter un utilisateur" onClose={onClose} busy={pending} closeOnBackdrop onSubmit={handleSubmit} error={error}
      footer={<>
        <button type="button" className={modal.secondary} onClick={onClose} disabled={pending}>Annuler</button>
        <button type="submit" className={modal.primary} disabled={pending}>{pending ? "Enregistrement…" : "Ajouter l’utilisateur"}</button>
      </>}>
      <fieldset className={modal.grid} disabled={pending}>
        <label className={modal.field}>Prénom
          <input required type="text" placeholder="Entrez votre prénom" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </label>
        <label className={modal.field}>Nom
          <input required type="text" placeholder="Entrez le nom" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </label>
        <label className={`${modal.field} ${modal.wide}`}>Adresse e-mail
          <input required type="email" placeholder="nom@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={`${modal.field} ${modal.wide}`}>Rôle
          <select value={role} required onChange={(e) => { setRole(e.target.value); if (e.target.value === "Admin") setEvent(""); }}>
            <option value="" disabled>Sélectionnez un rôle</option>
            {roles.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        {(role === "Sélecteur RH" || role === "Sélecteur Dev") && <label className={`${modal.field} ${modal.wide}`}>Événement du sélecteur (optionnel)
          <select value={event} disabled={eventsLoading} onChange={(e) => setEvent(e.target.value)}>
            <option value="">{eventsLoading ? "Chargement…" : "Aucun événement"}</option>
            {events.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </select>
        </label>}
      </fieldset>
    </Modal>
  );
}
export default function AddUserModal(props: AddUserModalProps) {
  return props.isOpen ? <AddUserModalForm {...props} /> : null;
}
