"use client";

import { Modal, modalStyles as modal } from "@/components/Modal";

import React, { useState } from "react";

// AddEventModal — creates an event via POST /api/events.

interface AddEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEventCreated: () => void;
}

const CATEGORY_OPTIONS = [
  { label: "Camp de recrutement / Camp", value: "CAMP" },
  { label: "Hackathon", value: "HACKATHON" },
  { label: "Formation", value: "FORMATION" },
  { label: "Événement général", value: "AUTRE" },
];

function AddEventModalForm({
  isOpen,
  onClose,
  onEventCreated,
}: AddEventModalProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("CAMP");
  const [quota, setQuota] = useState("");
  const [googleSheetUrl, setGoogleSheetUrl] = useState("");
  const [nbEvalRh, setNbEvalRh] = useState("1");
  const [nbEvalTechnique, setNbEvalTechnique] = useState("1");
  const [description, setDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);


  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // ── Client-side validation ──
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Le nom de l'événement est requis.");
      return;
    }

    const quotaNum = Number(quota);
    if (!quota || !Number.isInteger(quotaNum) || quotaNum <= 0) {
      setError("Le quota de participants doit être un nombre entier positif.");
      return;
    }

    const rhNum = nbEvalRh ? Number(nbEvalRh) : 0;
    const techNum = nbEvalTechnique ? Number(nbEvalTechnique) : 0;

    if (nbEvalRh && (!Number.isInteger(rhNum) || rhNum < 0)) {
      setError(
        "Le nombre d'évaluations RH doit être un entier positif ou zéro.",
      );
      return;
    }
    if (nbEvalTechnique && (!Number.isInteger(techNum) || techNum < 0)) {
      setError(
        "Le nombre d'évaluations techniques doit être un entier positif ou zéro.",
      );
      return;
    }

    if (rhNum + techNum < 1) {
      setError("Demandez au moins une évaluation (RH ou Technique) par candidature.");
      return;
    }

    // Build payload matching POST /api/events API specification
    const body: Record<string, unknown> = {
      name: trimmedName,
      quotaParticipants: quotaNum,
      nbEvalRh: rhNum,
      nbEvalTechnique: techNum,
    };

    // Include description with optional category indicator if needed
    let finalDesc = description.trim();
    if (category && category !== "AUTRE") {
      const hasCategoryTag =
        finalDesc.toUpperCase().includes(category) ||
        trimmedName.toUpperCase().includes(category);
      if (!hasCategoryTag) {
        finalDesc = finalDesc ? `[${category}] ${finalDesc}` : `[${category}]`;
      }
    }
    if (finalDesc) {
      body.description = finalDesc;
    }

    if (googleSheetUrl.trim()) {
      body.googleSheetUrl = googleSheetUrl.trim();
    }

    // ── Submit to backend ──
    setSubmitting(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || `Erreur serveur (${res.status}).`);
        return;
      }

      // Reset form state
      setName("");
      setQuota("");
      setDescription("");
      setGoogleSheetUrl("");
      setNbEvalRh("1");
      setNbEvalTechnique("1");

      onEventCreated();
      onClose();
    } catch {
      setError("Erreur réseau. Vérifiez votre connexion et réessayez.");
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <Modal title="Ajouter un événement" onClose={onClose} busy={submitting} closeOnBackdrop onSubmit={handleSubmit} error={error}
      footer={<>
        <button type="button" className={modal.secondary} onClick={onClose} disabled={submitting}>Annuler</button>
        <button type="submit" className={modal.primary} disabled={submitting}>
          {submitting ? <><span className={modal.spinner} />Création de l’événement…</> : "Ajouter l’événement"}
        </button>
      </>}>
      <fieldset className={modal.grid} disabled={submitting}>
        <label className={modal.field}>Nom de l’événement *
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Training Camp XIV" required />
        </label>
        <label className={modal.field}>Type d’événement
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className={modal.field}>Quota de participants *
          <input type="number" min="1" value={quota} onChange={(e) => setQuota(e.target.value)} placeholder="Ex: 60" required />
        </label>
        <label className={modal.field}>Lien Google Sheet (optionnel)
          <input type="url" value={googleSheetUrl} onChange={(e) => setGoogleSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/..." />
        </label>
        <label className={modal.field}>Évaluations RH requises
          <input type="number" min="0" value={nbEvalRh} onChange={(e) => setNbEvalRh(e.target.value)} placeholder="1" />
        </label>
        <label className={modal.field}>Évaluations techniques requises
          <input type="number" min="0" value={nbEvalTechnique} onChange={(e) => setNbEvalTechnique(e.target.value)} placeholder="1" />
        </label>
        <p className={`${modal.hint} ${modal.wide}`}>
          Avant d’importer les candidatures, il faudra au moins{" "}
          <strong>{Number(nbEvalRh) || 0} sélecteur(s) RH</strong> et{" "}
          <strong>{Number(nbEvalTechnique) || 0} sélecteur(s) technique(s)</strong>.
        </p>
        <label className={`${modal.field} ${modal.wide}`}>Description (optionnelle)
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description brève de l’événement et objectifs..." rows={3} />
        </label>
      </fieldset>
    </Modal>
  );
}

export default AddEventModal;

export function AddEventModal(props: AddEventModalProps) {
  return props.isOpen ? <AddEventModalForm {...props} /> : null;
}
