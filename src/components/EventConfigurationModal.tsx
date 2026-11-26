"use client";

import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/Dialog";
import styles from "./EventConfigurationModal.module.css";

const fieldLabels: Record<string, string> = {
  nom: "Nom", prenom: "Prénom", email: "Adresse e-mail", telephone: "Téléphone", education: "Formation", ecole: "École",
  competences: "Compétences", bio: "Présentation", motivation: "Motivation", disponibilite: "Disponibilités", souhait: "Souhait",
  cvUrl: "CV", githubUrl: "Profil GitHub", projets: "Projets",
};
const TYPES = ["RH", "Technique"] as const;

export interface EventConfiguration {
  event: {
    name: string;
    description: string | null;
    quotaParticipants: number | null;
    nbEvalRh: number;
    nbEvalTechnique: number;
    googleSheetUrl: string | null;
    status: string;
  };
  permissions: Record<string, string[]>;
  fields: string[];
  selectors?: Array<{ selectorType: string }>;
}

interface Props {
  eventId: number;
  data: EventConfiguration;
  onClose: () => void;
  onSaved: () => void;
}

// Mounted only while open, so the useState initialisers below always start from
// the latest server values and unsaved edits never leak between openings.
export function EventConfigurationModal({ eventId, data, onClose, onSaved }: Props) {
  const { event } = data;
  const closed = event.status === "termine";
  const [form, setForm] = useState({
    name: event.name,
    description: event.description ?? "",
    quotaParticipants: String(event.quotaParticipants ?? 1),
    nbEvalRh: String(event.nbEvalRh),
    nbEvalTechnique: String(event.nbEvalTechnique),
    googleSheetUrl: event.googleSheetUrl ?? "",
  });
  const [permissions, setPermissions] = useState<Record<string, string[]>>(data.permissions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const toggleField = (type: string, field: string, checked: boolean) =>
    setPermissions((current) => ({
      ...current,
      [type]: checked ? [...new Set([...(current[type] ?? []), field])] : (current[type] ?? []).filter((key) => key !== field),
    }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (closed || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          googleSheetUrl: form.googleSheetUrl.trim(),
          quotaParticipants: Number(form.quotaParticipants),
          nbEvalRh: Number(form.nbEvalRh),
          nbEvalTechnique: Number(form.nbEvalTechnique),
          permissions,
        }),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value.error || "Enregistrement impossible.");
      onSaved();
    } catch (err) {
      // Stay open so the administrator can correct the value without retyping everything.
      setError(err instanceof Error ? err.message : "Erreur réseau. Réessayez.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog onDismiss={onClose} busy={saving} className={styles.overlay} aria-labelledby="event-config-title">
      <form className={styles.modal} onSubmit={submit}>
        <header className={styles.header}>
          <div>
            <h2 id="event-config-title">Configuration de l’événement</h2>
            <p>{closed ? "Événement clôturé : consultation uniquement." : "Corrigez les informations saisies à la création."}</p>
          </div>
          <button type="button" className={styles.close} onClick={onClose} disabled={saving} aria-label="Fermer">×</button>
        </header>

        <div className={styles.body}>
          <fieldset disabled={closed || saving} className={styles.grid}>
            <label className={styles.wide}>Nom de l’événement
              <input required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>Maximum de participants
              <input type="number" required min="1" step="1" value={form.quotaParticipants} onChange={(e) => setForm({ ...form, quotaParticipants: e.target.value })} />
            </label>
            <label>Lien du Google Sheet initial
              <input type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value={form.googleSheetUrl} onChange={(e) => setForm({ ...form, googleSheetUrl: e.target.value })} />
            </label>
            <label>Évaluations RH par candidat
              <input type="number" required min="0" step="1" value={form.nbEvalRh} onChange={(e) => setForm({ ...form, nbEvalRh: e.target.value })} />
            </label>
            <label>Évaluations techniques par candidat
              <input type="number" required min="0" step="1" value={form.nbEvalTechnique} onChange={(e) => setForm({ ...form, nbEvalTechnique: e.target.value })} />
            </label>
            <label className={styles.wide}>Description
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
          </fieldset>
          {!closed && data.selectors && <p className={styles.hint}>Sélecteurs actifs : {TYPES.map((type) => `${data.selectors!.filter((s) => s.selectorType === type).length} ${type}`).join(" · ")}. Avec des candidatures importées, on ne peut pas exiger plus d’évaluations qu’il n’y a de sélecteurs.</p>}
          {!closed && <p className={styles.hint}>Les affectations sont mises à jour automatiquement. Tant qu’aucune évaluation n’est enregistrée, elles sont rééquilibrées ; ensuite, aucune affectation n’est retirée.</p>}

          <h3>Informations visibles par type de sélecteur</h3>
          <p className={styles.hint}>Décochez tous les champs pour ne communiquer aucune donnée de profil à ce type.</p>
          <div className={styles.policy}>
            {TYPES.map((type) => (
              <fieldset key={type} disabled={closed || saving}>
                <legend>{type}</legend>
                {data.fields.map((field) => (
                  <label className={styles.check} key={field}>
                    <input type="checkbox" checked={permissions[type]?.includes(field) ?? false} onChange={(e) => toggleField(type, field, e.target.checked)} />
                    {fieldLabels[field] ?? field.replaceAll("_", " ")}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </div>

        <footer className={styles.footer}>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={onClose} disabled={saving}>{closed ? "Fermer" : "Annuler"}</button>
            {!closed && <button type="submit" className={styles.primary} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</button>}
          </div>
        </footer>
      </form>
    </Dialog>
  );
}
