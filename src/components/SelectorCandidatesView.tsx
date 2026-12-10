"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import type { CandidateDetail } from "@/services/candidateService";
import styles from "./selectorCandidates.module.css";
import { safeWebUrl } from "@/lib/candidate-content";
import { CANDIDATE_FIELDS } from "@/lib/field-policy";
import { TableSkeleton } from "@/components/Skeleton";

type Decision = "accepter" | "rejeter" | "en_attente";
const decisionLabels = { accepter: "Acceptée", rejeter: "Refusée", en_attente: "En attente" };
const columns: Array<{ key: keyof CandidateDetail; label: string }> = [
  { key: "email", label: "Email" },
  { key: "telephone", label: "Téléphone" },
  { key: "education", label: "Formation" },
  { key: "competences", label: "Compétences" },
  { key: "disponibilite", label: "Disponibilité" },
  { key: "souhait", label: "Souhait" },
  { key: "bio", label: "Réponse technique" },
  { key: "motivation", label: "Motivation" },
  { key: "cvUrl", label: "CV" },
  { key: "githubUrl", label: "GitHub" },
  { key: "responses", label: "Autres réponses" },
];
const cellValue = (value: unknown): string => Array.isArray(value) ? value.map(cellValue).join(", ") : value && typeof value === "object" ? Object.entries(value).filter(([key]) => !CANDIDATE_FIELDS.includes(key)).map(([key, item]) => `${key} : ${typeof item === "object" ? JSON.stringify(item) : String(item)}`).join("\n") || "—" : value === null || value === undefined || value === "" ? "—" : String(value);

const candidateName = (candidate: CandidateDetail) => [candidate.prenom, candidate.nom].filter(Boolean).join(" ") || `Candidature #${candidate.id}`;
const hasContent = (candidate: CandidateDetail, key: keyof CandidateDetail) => {
  if (key === "cvUrl" || key === "githubUrl") return Boolean(safeWebUrl(String(candidate[key] ?? "")));
  const text = cellValue(candidate[key]).trim();
  return text !== "" && text !== "—";
};

interface Props {
  eventId: string;
  eventName: string;
  initialCandidates?: CandidateDetail[];
  initialCandidateId?: string;
  onEvaluationSuccess?: () => void;
  mode?: "queue" | "history";
}

export function SelectorCandidatesView({ eventId, eventName, initialCandidates = [], initialCandidateId, onEvaluationSuccess, mode = "queue" }: Props) {
  const { user } = useAuth();
  const selectorType = user?.role === "SELECTOR_RH" ? "RH" : "Technique";
  const needsEvaluation = (candidate: CandidateDetail) => mode === "history" ? candidate.evaluations.some((e) => e.selectorType === selectorType && e.decision) : !candidate.evaluations.some((e) => e.selectorType === selectorType && e.decision);
  const [candidates, setCandidates] = useState(() => initialCandidates.filter(needsEvaluation));
  const [selectedId, setSelectedId] = useState<string | undefined>(initialCandidateId ?? initialCandidates[0]?.id);
  const [loading, setLoading] = useState(true);
  const [closed, setClosed] = useState(false);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const saving = useRef(false);
  const workspace = useRef<HTMLElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const reservation = useRef<{ candidateId: string; leaseToken: string } | null>(null);
  const lastActivity = useRef(0);
  const [queueReason, setQueueReason] = useState("");
  const [reservationLost, setReservationLost] = useState(false);
  const queueBusy = useRef(false);
  const pullNext = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`/api/events/${eventId}/queue`, { method: "POST", signal, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Impossible de charger la file.");
    if (signal?.aborted) return;
    reservation.current = data.candidate ? { candidateId: data.candidate.id, leaseToken: data.leaseToken } : null;
    lastActivity.current = Date.now();
    setReservationLost(false);
    setCandidates(data.candidate ? [data.candidate] : []);
    setSelectedId(data.candidate?.id);
    setComment("");
    setQuery("");
    setClosed(data.eventStatus === "termine");
    setQueueReason(data.reason ?? "");
  }, [eventId]);
  const [visibleColumns, setVisibleColumns] = useState(columns.map((c) => c.key));
  const evaluationOf = (candidate: CandidateDetail) => candidate.evaluations.find((e) => e.selectorType === selectorType);

  useEffect(() => {
    if (window.matchMedia?.("(max-width: 767px)").matches)
      workspace.current?.scrollIntoView({ block: "start" });
  }, [selectedId]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (mode === "queue") {
          await pullNext(controller.signal);
          return;
        }
        const response = await fetch(`/api/events/${eventId}/candidates`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Impossible de charger les candidatures.");
        const data = await response.json();
        const rows: CandidateDetail[] = (data.candidates ?? []).filter((candidate: CandidateDetail) => {
          const reviewed = candidate.evaluations.some((e) => e.selectorType === selectorType && e.decision);
          return mode === "history" ? reviewed : !reviewed;
        });
        if (controller.signal.aborted) return;
        setCandidates(rows);
        setClosed(data.eventStatus === "termine");
        const selected = rows.find((c) => c.id === initialCandidateId) ?? rows[0];
        setSelectedId(selected?.id);
        setComment(selected?.evaluations.find((e) => e.selectorType === selectorType)?.comment ?? "");
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Erreur réseau.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [eventId, initialCandidateId, selectorType, mode, pullNext]);

  useEffect(() => {
    if (mode !== "queue" || closed || reservationLost) return;
    const controller = new AbortController();
    const activity = () => { lastActivity.current = Date.now(); };
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    let ticks = 0;
    const timer = window.setInterval(async () => {
      if (document.visibilityState === "hidden" || saving.current || queueBusy.current) return;
      queueBusy.current = true;
      try {
        const lease = reservation.current;
        if (!lease) {
          await pullNext(controller.signal);
        } else if (++ticks % 3 === 0 && Date.now() - lastActivity.current < 5 * 60 * 1000) {
          const response = await fetch(`/api/events/${eventId}/queue`, {
            method: "PATCH", signal: controller.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(lease),
          });
          if (!response.ok && !saving.current && reservation.current?.leaseToken === lease.leaseToken) {
            const data = await response.json();
            if (response.status === 409 || response.status === 403) setReservationLost(true);
            throw new Error(data.error || "Renouvellement impossible.");
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Erreur réseau.");
      } finally { queueBusy.current = false; }
    }, 10000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
    };
  }, [eventId, mode, closed, reservationLost, queueReason, pullNext]);

  const filtered = candidates.filter((candidate) => {
    const text = [candidate.prenom, candidate.nom, candidate.email, candidate.education].join(" ").toLowerCase();
    return text.includes(query.toLowerCase());
  });
  const current = candidates.find((candidate) => candidate.id === selectedId);
  const index = filtered.findIndex((candidate) => candidate.id === selectedId);
  const evaluation = current ? evaluationOf(current) : undefined;
  const select = (candidate: CandidateDetail) => {
    if (saving.current || candidate.id === selectedId) return;
    setSelectedId(candidate.id);
    setComment(evaluationOf(candidate)?.comment ?? "");
    setError("");
    setNotice("");
  };
  const updateFilter = (nextQuery: string) => {
    if (saving.current) return;
    setQuery(nextQuery);
    const next = candidates.find((candidate) => {
      return [candidate.prenom, candidate.nom, candidate.email, candidate.education].join(" ").toLowerCase().includes(nextQuery.toLowerCase());
    });
    setSelectedId(next?.id);
    setComment(next ? evaluationOf(next)?.comment ?? "" : "");
    setNotice("");
    setError("");
  };

  const save = async (decision: Decision, candidate = current) => {
    if (!candidate || saving.current || closed) return;
    const candidateComment = candidate.id === selectedId ? comment : evaluationOf(candidate)?.comment ?? "";
    setSelectedId(candidate.id);
    setComment(candidateComment);
    saving.current = true;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/evaluations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: candidate.id, decision, comment: candidateComment.trim(), ...(mode === "queue" ? { leaseToken: reservation.current?.leaseToken } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (mode === "queue" && [403, 409].includes(response.status)) setReservationLost(true);
        throw new Error(data.error || "Évaluation non enregistrée.");
      }
      if (mode === "queue") {
        reservation.current = null;
        setCandidates([]);
        setSelectedId(undefined);
        setComment("");
        setNotice(`${decisionLabels[decision]} · Décision enregistrée`);
        onEvaluationSuccess?.();
        await pullNext();
      } else {
        const saved = data.evaluation;
        setCandidates((rows) => rows.map((row) => row.id !== candidate.id ? row : { ...row, evaluations: [
          ...row.evaluations.filter((e) => e.selectorType !== selectorType),
          { id: saved.id, selectorName: user?.name ?? "", selectorType, decision: saved.decision, comment: saved.comment ?? "", evaluatedAt: saved.evaluatedAt,
            history: [{ id: crypto.randomUUID(), previousDecision: evaluationOf(candidate)?.decision ?? null, newDecision: saved.decision, previousComment: evaluationOf(candidate)?.comment ?? null, newComment: saved.comment, modifiedAt: saved.evaluatedAt }, ...(evaluationOf(candidate)?.history ?? [])] },
        ] }));
      }
      setNotice(`${decisionLabels[decision]} · Décision enregistrée`);
      if (mode === "history") onEvaluationSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur réseau. Réessayez.");
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };

  if (loading) return <TableSkeleton rows={7} columns={4} label="Chargement des candidatures…" />;

  const availableColumns = columns.filter((column) => candidates.some((candidate) => hasContent(candidate, column.key)));
  const shownColumns = availableColumns.filter((column) => visibleColumns.includes(column.key));
  const actions = (candidate = current) => {
    const decision = candidate ? evaluationOf(candidate)?.decision : null;
    return <div className={styles.decisionButtons} aria-label={candidate ? `Décision pour ${candidateName(candidate)}` : "Votre décision"} onClick={(e) => e.stopPropagation()}>
      <button type="button" className={styles.pending} disabled={!candidate || submitting || closed || reservationLost} aria-pressed={decision === "en_attente"} onClick={() => void save("en_attente", candidate)}>En attente</button>
      <button type="button" className={styles.reject} disabled={!candidate || submitting || closed || reservationLost} aria-pressed={decision === "rejeter"} onClick={() => void save("rejeter", candidate)}>Refuser</button>
      <button type="button" className={styles.accept} disabled={!candidate || submitting || closed || reservationLost} aria-pressed={decision === "accepter"} onClick={() => void save("accepter", candidate)}>Accepter</button>
    </div>;
  };

  return <section ref={workspace} className={styles.workspace} aria-label="Sélection des candidatures">
    <header className={styles.toolbar}>
      <div><Link className={styles.back} href={`/events/${eventId}`}>← {eventName}</Link>
        <h1>{mode === "history" ? "Mes évaluations" : "Mes candidatures"} <span>{candidates.length}</span></h1>
        <p>{closed ? "Événement clôturé · Lecture seule" : mode === "history" ? "Consultez ou modifiez vos évaluations enregistrées" : "File partagée · Une candidature réservée à la fois"}</p><Link href={`/events/${eventId}/${mode === "history" ? "candidatures" : "evaluations"}`}>{mode === "history" ? "Candidatures à évaluer" : "Mes évaluations enregistrées"}</Link></div>
    </header>
    <div className={styles.feedback} aria-live="polite">
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status" className={styles.success}>{notice}</p>}
      {submitting && <p role="status">Enregistrement…</p>}
      {mode === "queue" && (reservationLost || error && !current) && <button disabled={submitting} onClick={() => { setError(""); void pullNext().catch((err) => setError(err.message)); }}>Reprendre la sélection</button>}
    </div>
    <div className={styles.sheetControls}>
      {mode === "history" && <input disabled={submitting} aria-label="Rechercher une candidature" placeholder="Rechercher un nom, email…" value={query} onChange={(e) => updateFilter(e.target.value)} />}
      <details className={styles.columns}><summary>Colonnes</summary><fieldset><legend>Colonnes visibles</legend>{availableColumns.map((column) => <label key={column.key}><input type="checkbox" checked={visibleColumns.includes(column.key)} onChange={(e) => setVisibleColumns((keys) => e.target.checked ? [...keys, column.key] : keys.filter((key) => key !== column.key))} />{column.label}</label>)}</fieldset></details>
    </div>
    <div className={styles.sheet}>
      <table aria-label="Candidatures attribuées">
        <thead><tr><th scope="col">#</th><th scope="col">Candidat</th>{shownColumns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}<th scope="col">Ma décision</th></tr></thead>
        <tbody>{filtered.map((candidate, row) => {
          const decision = evaluationOf(candidate)?.decision;
          return <tr key={candidate.id} className={candidate.id === selectedId ? styles.selected : ""} aria-selected={candidate.id === selectedId} onClick={() => select(candidate)}>
            <td>{row + 1}</td><th scope="row"><button disabled={submitting} onClick={(e) => { e.stopPropagation(); select(candidate); }} aria-label={`Sélectionner ${candidateName(candidate)}`}>{candidateName(candidate)}</button><small>#{candidate.id}</small></th>
            {shownColumns.map((column) => <td key={column.key}>{(column.key === "cvUrl" || column.key === "githubUrl") && safeWebUrl(String(candidate[column.key] ?? "")) ? <a target="_blank" rel="noreferrer" href={safeWebUrl(String(candidate[column.key]))!}>{column.label}</a> : <span className={styles.cellText} title={cellValue(candidate[column.key])}>{cellValue(candidate[column.key])}</span>}</td>)}
            <td className={styles.rowDecision}><span className={styles[decision ?? "unreviewed"]}>{decision ? decisionLabels[decision] : "Non évaluée"}</span>{actions(candidate)}</td>
          </tr>;
        })}</tbody>
      </table>
      {!!candidates.length && !filtered.length && <p className={styles.empty}>Aucune candidature ne correspond à cette recherche.</p>}
    </div>
    {current && <article className={styles.candidateCard}>
      <header className={styles.cardHeader}><Link href={`/events/${eventId}`} aria-label="Retour à l’événement">←</Link><span>{index >= 0 ? index + 1 : "—"} / {filtered.length}</span><span className={styles[evaluation?.decision ?? "unreviewed"]}>{evaluation?.decision ? decisionLabels[evaluation.decision] : "Non évaluée"}</span></header>
      <div className={styles.cardIdentity}><div className={styles.avatar}>{current.prenom[0]}{current.nom[0]}</div><div><h2>{candidateName(current)}</h2><p>Dossier #{current.id} · {current.education || "Formation non renseignée"}</p></div></div>
      <dl>{columns.filter((column) => hasContent(current, column.key)).map((column) => <div key={column.key}><dt>{column.label}</dt><dd>{(column.key === "cvUrl" || column.key === "githubUrl") && safeWebUrl(String(current[column.key] ?? "")) ? <a target="_blank" rel="noreferrer" href={safeWebUrl(String(current[column.key]))!}>Ouvrir {column.label}</a> : cellValue(current[column.key])}</dd></div>)}</dl>
      {current.projets.length > 0 && <section><h3>Projets</h3>{current.projets.map((project, i) => <p key={i}>{project.title} — {project.description}</p>)}</section>}
    </article>}
    {current && <div className={styles.note}><label htmlFor="evaluation-comment">Commentaire pour {current.prenom || candidateName(current)}</label><textarea id="evaluation-comment" disabled={submitting || closed} value={comment} maxLength={10000} onChange={(e) => setComment(e.target.value)} placeholder="Justifiez votre décision (optionnel)…" /></div>}
    {mode === "history" && current && <details className={styles.note}><summary>Historique des décisions et commentaires</summary>{evaluation?.history?.map((entry) => <p key={entry.id}>{new Date(entry.modifiedAt).toLocaleString("fr-FR")} · {entry.previousDecision || "Sans décision"} → {entry.newDecision} · {entry.previousComment || "Sans commentaire"} → {entry.newComment || "Sans commentaire"}</p>)}</details>}
    {!candidates.length && <div className={styles.empty}><p>{mode === "history" ? "Aucune évaluation enregistrée." : (closed ? "Événement clôturé." : queueReason === "capacity" ? "Votre capacité d’évaluation est atteinte." : "Aucune candidature disponible pour le moment. La file se met à jour automatiquement.")}</p><Link href={`/events/${eventId}`}>Retour au tableau de bord</Link></div>}
    {current && <footer className={styles.mobileActions}>
      {mode === "history" && <div className={styles.navigation}><button disabled={index <= 0 || submitting} onClick={() => select(filtered[index - 1])}>← Précédente</button><span>{index >= 0 ? index + 1 : "—"} / {filtered.length}</span><button disabled={index < 0 || index >= filtered.length - 1 || submitting} onClick={() => select(filtered[index + 1])}>Suivante →</button></div>}
      {actions()}
    </footer>}
  </section>;
}
