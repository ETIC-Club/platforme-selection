"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Modal, modalStyles as modal } from "@/components/Modal";
import styles from "./EventConfigurationModal.module.css";

// Labels for events imported before CSV headers were kept verbatim; new events show the headers themselves.
const legacyLabels: Record<string, string> = {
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
    trackField?: string | null;
    trackQuotas?: Record<string, number>;
  };
  permissions: Record<string, string[]>;
  /** Columns of the imported CSV files, in file order. Empty until a first import. */
  fields: string[];
  /** CSV columns with few distinct answers, usable to split the participants. */
  trackColumns?: Array<{ column: string; values: Array<{ value: string; count: number }> }>;
  selectors?: Array<{ selectorType: string }>;
}

interface Props {
  eventId: string;
  data: EventConfiguration;
  onClose: () => void;
  onSaved: () => void;
  /** Opened right after an import: bring the column choice into view. */
  focusColumns?: boolean;
}

// Mounted only while open, so the useState initialisers below always start from
// the latest server values and unsaved edits never leak between openings.
export function EventConfigurationModal({ eventId, data, onClose, onSaved, focusColumns }: Props) {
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
  const [trackField, setTrackField] = useState(event.trackField ?? "");
  const [quotas, setQuotas] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(event.trackQuotas ?? {}).map(([value, quota]) => [value, String(quota)])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const columnsRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focusColumns) columnsRef.current?.scrollIntoView({ block: "start" }); }, [focusColumns]);

  const trackColumns = data.trackColumns ?? [];
  const trackValues = trackColumns.find((c) => c.column === trackField)?.values ?? [];

  const toggleField = (type: string, field: string, checked: boolean) =>
    setPermissions((current) => ({
      ...current,
      [type]: checked ? [...new Set([...(current[type] ?? []), field])] : (current[type] ?? []).filter((key) => key !== field),
    }));

  const chooseTrackField = (column: string) => {
    setTrackField(column);
    // Suggest an even split of the participant quota, e.g. 64 places over 4 formations → 16 each.
    const values = trackColumns.find((c) => c.column === column)?.values ?? [];
    const share = values.length ? Math.floor(Number(form.quotaParticipants) / values.length) : 0;
    setQuotas(Object.fromEntries(values.map(({ value }) => [value, share > 0 ? String(share) : ""])));
  };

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
          trackField: trackField || null,
          trackQuotas: trackField
            ? Object.fromEntries(Object.entries(quotas).filter(([, quota]) => quota.trim() !== "").map(([value, quota]) => [value, Number(quota)]))
            : {},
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

  const quotaTotal = Object.values(quotas).reduce((sum, quota) => sum + (Number(quota) || 0), 0);

  return (
    <Modal size="large" title="Configuration de l’événement" onClose={onClose} busy={saving} onSubmit={submit} error={error}
      subtitle={closed ? "Événement clôturé : consultation uniquement." : focusColumns ? "Choisissez les colonnes du CSV que chaque type de sélecteur peut consulter." : "Corrigez les informations saisies à la création."}
      footer={<>
        <button type="button" className={modal.secondary} onClick={onClose} disabled={saving}>{closed ? "Fermer" : "Annuler"}</button>
        {!closed && <button type="submit" className={modal.primary} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</button>}
      </>}>
      <fieldset disabled={closed || saving} className={modal.grid}>
        <label className={`${modal.field} ${modal.wide}`}>Nom de l’événement
          <input required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className={modal.field}>Maximum de participants
          <input type="number" required min="1" step="1" value={form.quotaParticipants} onChange={(e) => setForm({ ...form, quotaParticipants: e.target.value })} />
        </label>
        <label className={modal.field}>Lien du Google Sheet initial
          <input type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value={form.googleSheetUrl} onChange={(e) => setForm({ ...form, googleSheetUrl: e.target.value })} />
        </label>
        <label className={modal.field}>Évaluations RH par candidat
          <input type="number" required min="0" step="1" value={form.nbEvalRh} onChange={(e) => setForm({ ...form, nbEvalRh: e.target.value })} />
        </label>
        <label className={modal.field}>Évaluations techniques par candidat
          <input type="number" required min="0" step="1" value={form.nbEvalTechnique} onChange={(e) => setForm({ ...form, nbEvalTechnique: e.target.value })} />
        </label>
        <label className={`${modal.field} ${modal.wide}`}>Description
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
      </fieldset>
      {!closed && data.selectors && <p className={modal.hint}>Sélecteurs actifs : {TYPES.map((type) => `${data.selectors!.filter((s) => s.selectorType === type).length} ${type}`).join(" · ")}. Avec des candidatures importées, on ne peut pas exiger plus d’évaluations qu’il n’y a de sélecteurs.</p>}
      {!closed && <p className={modal.hint}>La file partagée applique les besoins RH et Technique à chaque demande. Les candidatures sont réservées une par une ; les évaluations enregistrées sont conservées.</p>}

      <h3>Répartition des participants</h3>
      {trackColumns.length ? <>
        <p className={modal.hint}>Limitez les acceptations par groupe, par exemple par formation choisie. Laissez un quota vide pour ne pas limiter ce groupe.</p>
        <fieldset disabled={closed || saving} className={modal.grid}>
          <label className={`${modal.field} ${modal.wide}`}>Colonne de répartition
            <select value={trackField} onChange={(e) => chooseTrackField(e.target.value)}>
              <option value="">Aucune répartition</option>
              {trackColumns.map(({ column, values }) => <option key={column} value={column}>{column} ({values.length} valeurs)</option>)}
            </select>
          </label>
          {trackValues.map(({ value, count }) => (
            <label className={modal.field} key={value}>{value} <small>({count} candidature{count > 1 ? "s" : ""})</small>
              <input type="number" min="0" step="1" placeholder="Sans limite" value={quotas[value] ?? ""} onChange={(e) => setQuotas({ ...quotas, [value]: e.target.value })} />
            </label>
          ))}
        </fieldset>
        {trackField && quotaTotal > Number(form.quotaParticipants) && <p className={modal.hint}>La somme des quotas ({quotaTotal}) dépasse le maximum de participants ({form.quotaParticipants}) : le maximum global reste appliqué.</p>}
      </> : <p className={modal.hint}>Disponible après l’import d’un CSV contenant une colonne à choix (par exemple la formation souhaitée).</p>}

      <h3 ref={columnsRef}>Colonnes visibles par type de sélecteur</h3>
      {data.fields.length ? <>
        <p className={modal.hint}>Les colonnes proviennent du CSV importé. Décochez tout pour ne communiquer aucune donnée de profil à ce type.</p>
        <div className={styles.policy}>
          {TYPES.map((type) => (
            <fieldset key={type} disabled={closed || saving}>
              <legend>{type}</legend>
              <div className={styles.bulk}>
                <button type="button" onClick={() => setPermissions((current) => ({ ...current, [type]: [...data.fields] }))}>Tout cocher</button>
                <button type="button" onClick={() => setPermissions((current) => ({ ...current, [type]: [] }))}>Tout décocher</button>
              </div>
              {data.fields.map((field) => (
                <label className={styles.check} key={field}>
                  <input type="checkbox" checked={permissions[type]?.includes(field) ?? false} onChange={(e) => toggleField(type, field, e.target.checked)} />
                  {legacyLabels[field] ?? field}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      </> : <p className={modal.hint}>Importez d’abord le fichier CSV des candidatures : ses colonnes deviendront les informations que vous pourrez partager avec les sélecteurs RH et Technique.</p>}
    </Modal>
  );
}
