"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardSkeleton } from "./Skeleton";
import type { eventManagement } from "@/lib/event-management";
import { CsvImportModal } from "./CsvImportModal";
import { CloseEventModal } from "./CloseEventModal";
import { EventConfigurationModal } from "./EventConfigurationModal";
import styles from "./eventManagement.module.css";

type Management = Awaited<ReturnType<typeof eventManagement>>;

export function AdminEventDashboard({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [data, setData] = useState<Management | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [configurationOpen, setConfigurationOpen] = useState(false);
  const [focusColumns, setFocusColumns] = useState(false);
  // Set when the import popup hands over to the configuration: open it once the new columns are loaded.
  const configureAfterLoad = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/${eventId}/configuration`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Chargement impossible.");
      if (controller.signal.aborted) return;
      setData(value);
      if (configureAfterLoad.current) { configureAfterLoad.current = false; setFocusColumns(true); setConfigurationOpen(true); }
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [eventId, version]);
  const refresh = () => setVersion((n) => n + 1);
  const mutate = async (url: string, method: string, body: unknown) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Opération impossible.");
      setNotice(value.sheetUrl ? "Export Google Sheets terminé." : "Modifications enregistrées.");
      refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Erreur réseau."); refresh(); }
    finally { setBusy(false); }
  };
  if (!data) return error ? <p role="alert">{error}</p> : <DashboardSkeleton />;
  const { event, metrics: m } = data;
  const closed = event.status === "termine";
  // Evaluator readiness per track: the CSV can only be imported once both are satisfied.
  const readiness = (["RH", "Technique"] as const).map((type) => ({
    type,
    required: type === "RH" ? event.nbEvalRh : event.nbEvalTechnique,
    available: data.selectors.filter((selector) => selector.selectorType === type).length,
  }));
  const ready = readiness.every((track) => track.available >= track.required);
  const hasManualCapacity = data.selectors.some((selector) => selector.targetCandidates !== null);
  const blindTypes = readiness.filter((track) => track.required > 0 && !data.permissions[track.type]?.length).map((track) => track.type);
  const openColumns = () => { setFocusColumns(true); setConfigurationOpen(true); };
  const stats = [
    ["Candidatures", m.candidates], ["Prises en charge", m.assigned], ["Sans prise en charge", m.unassigned],
    ["Évaluations nécessaires", m.required], ["Réalisées", m.completed], ["Restantes", m.remaining],
    ["Complètement évaluées", m.fullyEvaluated], ["Acceptées", m.accepted], ["Refusées", m.rejected],
    ["En attente", m.pending], ["Places restantes", Math.max(0, (event.quotaParticipants ?? 0) - m.accepted)],
  ];
  // Popups stay outside the <section>: its `.container button/h2/p/a` rules would
  // otherwise restyle every popup (e.g. turn the close button into a green button).
  return <>
  <section className={styles.container}>
    <header className={styles.header}><div><h1>{event.name}</h1><p>{closed ? "Événement clôturé · Consultation et export" : "Administration de la sélection"}{event.archivedAt ? " · Archivé" : ""}</p></div>
      <div className={styles.actions}>
        <button aria-haspopup="dialog" onClick={() => { setFocusColumns(false); setConfigurationOpen(true); }}>Configuration</button>
        {!!m.candidates && <Link href={`/events/${eventId}/selection`}>Sélection finale</Link>}
        {!closed && <><button disabled={!ready} title={ready ? undefined : "Ajoutez d’abord les sélecteurs requis"} onClick={() => setImportOpen(true)}>Importer un CSV</button><button disabled={busy} onClick={() => setCloseOpen(true)}>Clôturer l’événement</button></>}
        {closed && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/export`, "POST", {})}>Exporter vers Google Sheets</button>}
      </div>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}{notice && <p role="status" className={styles.notice}>{notice}</p>}
    {!closed && (!ready || !m.candidates) && <section className={styles.panel} aria-label="Préparation de l’événement">
      <h2>{ready ? "Prêt pour l’import des candidatures" : "Préparation : ajoutez les sélecteurs requis"}</h2>
      <ul className={styles.checklist}>{readiness.map((track) => <li key={track.type} className={track.available >= track.required ? styles.ok : styles.todo}>
        {track.available >= track.required ? "✓" : "✗"} Sélecteurs {track.type} : {track.available} actif(s) pour {track.required} requis par candidature
        {track.available < track.required && ` — il en manque ${track.required - track.available}`}
      </li>)}</ul>
      {!ready && <p><Link href={`/events/${eventId}/selectors`}>Ajouter des sélecteurs</Link> ou réduire le nombre d’évaluations dans « Configuration ».</p>}
    </section>}
    {!closed && !!m.candidates && !!blindTypes.length && <section className={styles.panel} aria-label="Colonnes visibles">
      <h2>Choisissez les colonnes visibles</h2>
      <p className={styles.todo}>Aucune colonne du CSV n’est partagée avec les sélecteurs {blindTypes.join(" et ")} : ils verront des candidatures sans contenu.</p>
      <button aria-haspopup="dialog" onClick={openColumns}>Configurer les colonnes</button>
    </section>}
    {!!data.tracks.length && <section className={styles.panel} aria-label="Répartition des participants">
      <div className={styles.header}><h2>Répartition · {data.event.trackField}</h2><Link href={`/events/${eventId}/selection`}>Ouvrir la sélection finale</Link></div>
      <ul className={styles.checklist}>{data.tracks.map((track) => <li key={track.value} className={track.quota !== null && track.accepted >= track.quota ? styles.ok : undefined}>
        {track.value} : {track.accepted} accepté(s){track.quota !== null ? ` / ${track.quota}` : ""} · {track.candidates} candidature(s)
      </li>)}</ul>
    </section>}
    <div className={styles.stats}>{stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <section className={styles.panel}><h2>Progression des évaluations</h2><p>Les décisions enregistrées comptent, y compris « En attente ». Les réservations en cours ne sont pas des évaluations terminées.</p>
      {[['RH', m.rhCompleted, m.rhRequired], ['Technique', m.techCompleted, m.techRequired]].map(([label, done, required]) => <label key={label}>{label} : {done} / {required}<progress value={Number(done)} max={Number(required) || 1} /></label>)}
    </section>
    <section className={styles.panel}>
      <div className={styles.header}><h2>File partagée et sélecteurs</h2><div className={styles.actions}><Link href={`/events/${eventId}/selectors`}>Gérer les sélecteurs</Link>{!closed && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/assignments`, "POST", {})}>Vérifier la capacité de la file</button>}{!closed && hasManualCapacity && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/assignments`, "POST", { automaticCapacity: true })}>Mettre toutes les capacités en automatique</button>}</div></div>
      <p role={m.missingRh + m.missingTechnique ? "status" : undefined}>{m.missingRh + m.missingTechnique ? `${m.missingRh} places RH et ${m.missingTechnique} techniques manquantes. ${ready ? "Mettez les capacités en automatique (champ vide)." : "Ajoutez des sélecteurs ou réduisez le nombre d’évaluations requises."}` : "Capacité suffisante. Les candidatures sont réservées à la demande par les sélecteurs."}</p>
      <div className={styles.scroll}><table><thead><tr><th>Sélecteur</th><th>Type</th><th>Évaluées / prises en charge</th><th>Capacité</th></tr></thead><tbody>{data.selectors.map((selector) => {
        return <tr key={selector.id}><td>{selector.user.fullName || selector.user.email}</td><td>{selector.selectorType}</td><td>{selector.reviewedCount} / {selector.assignedCount}</td><td>
          <form onSubmit={(e) => { e.preventDefault(); const input = new FormData(e.currentTarget); void mutate(`/api/events/${eventId}/selectors/${selector.id}`, "PATCH", { targetCandidates: input.get("capacity") ? Number(input.get("capacity")) : null }); }}><input aria-label={`Capacité de ${selector.user.fullName || selector.user.email}`} name="capacity" key={selector.targetCandidates ?? "auto"} type="number" min="1" placeholder="Auto" defaultValue={selector.targetCandidates ?? ""} disabled={closed || busy} />{!closed && <button disabled={busy}>Appliquer</button>}</form>
        </td></tr>;
      })}</tbody></table></div>
    </section>
    <section className={styles.panel}><div className={styles.header}><h2>Suivi par candidature</h2><Link href={`/events/${eventId}/candidatures`}>Décisions finales</Link></div>
      <div className={styles.scroll}><table><thead><tr><th>Candidat</th><th>RH</th><th>Technique</th><th>Total</th><th>Évaluées + réservées RH / Technique</th><th>Source CSV</th></tr></thead><tbody>{data.coverage.map((candidate) => <tr key={candidate.id}>
        <td><Link href={`/events/${eventId}/candidatures/${candidate.id}`}>{candidate.name || `#${candidate.id}`}</Link></td><td>{candidate.rhCompleted}/{candidate.rhRequired}</td><td>{candidate.techniqueCompleted}/{candidate.techniqueRequired}</td><td>{candidate.rhCompleted + candidate.techniqueCompleted}/{candidate.rhRequired + candidate.techniqueRequired}</td><td className={candidate.rhAssigned < candidate.rhRequired || candidate.techniqueAssigned < candidate.techniqueRequired ? styles.short : undefined}>{candidate.rhAssigned} / {candidate.techniqueAssigned}</td><td>{candidate.source ? `${candidate.source.filename} · Enregistrement ${candidate.source.row} (en-tête = 1)` : "Import historique — correspondance source inconnue"}</td>
      </tr>)}</tbody></table></div>
    </section>
    {!!data.exports.length && <section className={styles.panel}><h2>Historique des exports</h2>{data.exports.map((item) => <div className={styles.exportRow} key={item.id}><span>{item.destination === "sheets" ? item.sheetTabName : "CSV"} · {item.nbCandidatesExported} candidats · {item.status}</span>
      {item.destination === "sheets" && item.status === "completed" && <a target="_blank" rel="noreferrer" href={`https://docs.google.com/spreadsheets/d/${item.spreadsheetId}/edit#gid=${item.sheetId}`}>Ouvrir l’onglet</a>}
      {item.destination === "sheets" && item.status !== "completed" && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/export`, "POST", { exportId: item.id })}>Réessayer cet export</button>}{item.error && <p className={styles.error}>{item.error}</p>}
    </div>)}</section>}
  </section>
    {configurationOpen && <EventConfigurationModal eventId={eventId} data={data} focusColumns={focusColumns} onClose={() => setConfigurationOpen(false)}
      onSaved={() => { setConfigurationOpen(false); setError(""); setNotice("Configuration enregistrée."); refresh(); router.refresh(); }} />}
    {importOpen && <CsvImportModal eventId={eventId} userRole="SUPER_ADMIN" onClose={() => setImportOpen(false)} onImportComplete={refresh}
      onConfigureColumns={() => { setImportOpen(false); configureAfterLoad.current = true; refresh(); }} />}
    <CloseEventModal isOpen={closeOpen} eventId={eventId} eventName={event.name} onClose={() => { setCloseOpen(false); refresh(); }} />
  </>;
}
