"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { getRanking } from "@/lib/ranking";
import { TableSkeleton } from "./Skeleton";
import styles from "./eventManagement.module.css";
import sheet from "./selectionSheet.module.css";

type Ranking = Awaited<ReturnType<typeof getRanking>>;
type Status = "all" | "open" | "accepte" | "refuse";
type Decision = "accepted" | "refused" | "none";
const ALL = "__all__";

/**
 * The coordinators' sheet: all candidates, best evaluated first, one tab per
 * group (formation). Nothing is accepted automatically: each final decision is
 * a click, and the server refuses it once the group or the event is full.
 */
export function SelectionSheet({ eventId }: { eventId: string }) {
  const [data, setData] = useState<Ranking | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [track, setTrack] = useState(ALL);
  const [status, setStatus] = useState<Status>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/${eventId}/ranking`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Chargement impossible.");
      if (!controller.signal.aborted) setData(value);
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [eventId, version]);

  if (!data) return error ? <p role="alert">{error}</p> : <TableSkeleton rows={8} columns={6} label="Chargement de la sélection…" />;

  const closed = data.event.status === "termine";
  const eventFull = data.event.quotaParticipants !== null && data.accepted >= data.event.quotaParticipants;
  const tracks = new Map(data.tracks.map((t) => [t.value, t]));
  const inTrack = data.candidates.filter((c) => track === ALL || c.track === track);
  const rank = new Map(inTrack.map((c, index) => [c.id, index + 1]));
  const text = query.trim().toLowerCase();
  const rows = inTrack.filter((c) =>
    (status === "all" || (status === "open" ? c.finalStatus !== "accepte" && c.finalStatus !== "refuse" : c.finalStatus === status)) &&
    (!text || `${c.name} ${c.email ?? ""}`.toLowerCase().includes(text)));

  const decide = async (candidateId: string, decision: Decision) => {
    setBusyId(candidateId); setError("");
    try {
      const response = await fetch(`/api/candidates/${candidateId}/decision`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: decision }),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value.error || "Décision non enregistrée.");
    } catch (err) { setError(err instanceof Error ? err.message : "Erreur réseau."); }
    finally { setBusyId(null); setVersion((n) => n + 1); }
  };

  const fullReason = (candidateTrack: string | null) => {
    const group = candidateTrack === null ? undefined : tracks.get(candidateTrack);
    if (group && group.quota !== null && group.accepted >= group.quota) return `Groupe « ${group.value} » complet`;
    if (eventFull) return "Nombre maximum de participants atteint";
    return null;
  };

  return <section className={styles.container}>
    <header className={styles.header}>
      <div><Link href={`/events/${eventId}`}>← {data.event.name}</Link><h1>Sélection finale</h1>
        <p>Classement par score d’évaluation. Les acceptations se font à la main, groupe par groupe.</p></div>
      <div className={sheet.total}><span>Acceptés</span><strong>{data.accepted}{data.event.quotaParticipants !== null ? ` / ${data.event.quotaParticipants}` : ""}</strong></div>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!data.event.trackField && <p className={styles.notice}>Aucune répartition n’est configurée. Choisissez la colonne « formation » et ses quotas dans la configuration de l’événement pour limiter les acceptations par groupe.</p>}

    {!!data.tracks.length && <div className={sheet.tabs} role="tablist" aria-label="Groupes">
      <button role="tab" aria-selected={track === ALL} className={track === ALL ? sheet.active : undefined} onClick={() => setTrack(ALL)}>
        Tous <small>{data.candidates.length}</small>
      </button>
      {data.tracks.map((t) => <button key={t.value} role="tab" aria-selected={track === t.value} className={`${track === t.value ? sheet.active : ""} ${t.quota !== null && t.accepted >= t.quota ? sheet.complete : ""}`} onClick={() => setTrack(t.value)}>
        {t.value} <small>{t.accepted}{t.quota !== null ? `/${t.quota}` : ""} acceptés · {t.candidates}</small>
      </button>)}
    </div>}

    <div className={sheet.filters}>
      <input aria-label="Rechercher un candidat" placeholder="Rechercher un nom, un e-mail…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select aria-label="Filtrer par décision" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
        <option value="all">Toutes les décisions</option>
        <option value="open">À décider</option>
        <option value="accepte">Acceptés</option>
        <option value="refuse">Refusés</option>
      </select>
    </div>

    <div className={`${styles.scroll} ${sheet.tall}`}>
      <table aria-label="Classement des candidatures">
        <thead><tr><th>Rang</th><th>Candidat</th>{data.event.trackField && <th>{data.event.trackField}</th>}<th>Score</th><th>Avis ✓ / ~ / ✗</th><th>Évaluations</th><th>Décision finale</th></tr></thead>
        <tbody>{rows.map((c) => {
          const reason = c.finalStatus === "accepte" ? null : fullReason(c.track);
          const busy = busyId !== null;
          return <tr key={c.id} className={c.finalStatus === "accepte" ? sheet.accepted : c.finalStatus === "refuse" ? sheet.refused : undefined}>
            <td>{rank.get(c.id)}</td>
            <td><Link href={`/events/${eventId}/candidatures/${c.id}`}>{c.name}</Link>{c.email && <small className={sheet.sub}>{c.email}</small>}</td>
            {data.event.trackField && <td>{c.track ?? "—"}</td>}
            <td><strong>{c.score === null ? "—" : `${c.score} %`}</strong></td>
            <td>{c.accepts} / {c.pending} / {c.rejects}{c.comments ? <small className={sheet.sub}>{c.comments} commentaire(s)</small> : null}</td>
            <td>{c.decided} / {c.required}</td>
            <td><div className={sheet.decision}>
              {c.finalStatus === "accepte" ? <span className={sheet.badgeAccepted}>Accepté</span> : c.finalStatus === "refuse" ? <span className={sheet.badgeRefused}>Refusé</span> : null}
              {!closed && c.finalStatus !== "accepte" && <button disabled={busy || !!reason} title={reason ?? undefined} onClick={() => void decide(c.id, "accepted")}>Accepter</button>}
              {!closed && c.finalStatus !== "refuse" && <button className={sheet.refuse} disabled={busy} onClick={() => void decide(c.id, "refused")}>Refuser</button>}
              {!closed && c.finalStatus && <button className={sheet.reset} disabled={busy} onClick={() => void decide(c.id, "none")}>Annuler</button>}
              {reason && !closed && <small className={sheet.sub}>{reason}</small>}
            </div></td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <p className={sheet.empty}>Aucune candidature ne correspond.</p>}
    </div>
    <p>Score : moyenne des avis des sélecteurs (Accepter = 100, En attente = 50, Refuser = 0). À score égal, le plus grand nombre d’avis favorables passe devant, puis l’ordre d’inscription.</p>
  </section>;
}
