"use client";

import { Modal, modalStyles as modal } from "@/components/Modal";

import { useEffect, useState } from "react";

type User = {
  id: string;
  name: string;
  email: string;
  joined: string;
  events: number;
  candidates: number;
  role: string;
  roleType: string;
};

type Event = {
  id: string;
  name: string;
};

type EditUserModalProps = {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onUserUpdated: () => Promise<void>;
};

const roles = ["Admin", "Sélecteur RH", "Sélecteur Dev"];

function EditUserModalForm({
  isOpen,
  user,
  onClose,
  onUserUpdated,
}: EditUserModalProps) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState(user?.role ?? "");
  const [event, setEvent] = useState("");

  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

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
        setEvents(data.events ?? []);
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

  const isSelector =
    role === "Sélecteur RH" ||
    role === "Sélecteur Dev" ||
    role === "Selector RH" ||
    role === "Selector Technique";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!user) {
      return;
    }

    if (!name.trim()) {
      setError("Veuillez entrer le nom.");
      return;
    }

    if (!email.trim()) {
      setError("Veuillez entrer l'adresse e-mail.");
      return;
    }

    try {
      setIsSaving(true);
      setError("");

      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: user.id,
          name: name.trim(),
          email: email.trim(),
          role,
          event,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible de modifier l'utilisateur.");
        return;
      }

      await onUserUpdated();
      onClose();
    } catch {
      setError(
        "Une erreur est survenue lors de la modification de l'utilisateur.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal title="Modifier l’utilisateur" onClose={onClose} busy={isSaving} closeOnBackdrop onSubmit={handleSubmit} error={error}
      footer={<>
        <button type="button" className={modal.secondary} onClick={onClose} disabled={isSaving}>Annuler</button>
        <button type="submit" className={modal.primary} disabled={isSaving}>{isSaving ? "Modification…" : "Modifier l’utilisateur"}</button>
      </>}>
      <fieldset className={modal.grid} disabled={isSaving}>
        <label className={`${modal.field} ${modal.wide}`}>Nom complet
          <input type="text" placeholder="Entrez le nom complet" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={`${modal.field} ${modal.wide}`}>Adresse e-mail
          <input type="email" placeholder="nom@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={`${modal.field} ${modal.wide}`}>Rôle
          <select value={role} onChange={(e) => {
            const selectedRole = e.target.value;
            setRole(selectedRole);
            if (selectedRole === "Admin" || selectedRole === "DEV") setEvent("");
          }}>
            {roles.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        {isSelector && <label className={`${modal.field} ${modal.wide}`}>Événement du sélecteur (optionnel)
          <select value={event} onChange={(e) => setEvent(e.target.value)} disabled={eventsLoading}>
            <option value="">{eventsLoading ? "Chargement des événements…" : "Aucun événement (optionnel)"}</option>
            {events.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </select>
        </label>}
      </fieldset>
    </Modal>
  );
}
export default function EditUserModal(props: EditUserModalProps) {
  return props.isOpen && props.user ? (
    <EditUserModalForm key={props.user.id} {...props} />
  ) : null;
}
