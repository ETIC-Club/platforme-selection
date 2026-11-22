"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { eventManagement } from "@/lib/event-management";
import { CsvImportModal } from "./CsvImportModal";
import { CloseEventModal } from "./CloseEventModal";
import styles from "./eventManagement.module.css";

type Management = Awaited<ReturnType<typeof eventManagement>>;
const fieldLabels: Record<string, string> = { nom: "Nom", prenom: "Prénom", email: "Adresse e-mail", telephone: "Téléphone", education: "Formation", ecole: "École", competences: "Compétences", bio: "Présentation", motivation: "Motivation", disponibilite: "Disponibilités", souhait: "Souhait", cvUrl: "CV", githubUrl: "Profil GitHub", projets: "Projets" };

export function AdminEventDashboard({ eventId }: { eventId: number }) {
  const [data, setData] = useState<Management | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [configurationOpen, setConfigurationOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", quotaParticipants: 1, nbEvalRh: 1, nbEvalTechnique: 1, googleSheetUrl: "" });
  const [permissions, setPermissions] = useState<Record<string, string[]>>({ RH: [], Technique: [] });
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/${eventId}/configuration`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Chargement impossible.");
      if (controller.signal.aborted) return;
      setData(value);
      setForm({ name: value.event.name, description: value.event.description ?? "", quotaParticipants: value.event.quotaParticipants ?? 1,
        nbEvalRh: value.event.nbEvalRh, nbEvalTechnique: value.event.nbEvalTechnique, googleSheetUrl: value.event.googleSheetUrl ?? "" });
      setPermissions(value.permissions);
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
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Chargement du tableau de bord…"}</p>;
  const { event, metrics: m } = data;
  const closed = event.status === "termine";
  const stats = [
    ["Candidatures", m.candidates], ["Affectées", m.assigned], ["Non affectées", m.unassigned],
    ["Évaluations nécessaires", m.required], ["Réalisées", m.completed], ["Restantes", m.remaining],
    ["Complètement évaluées", m.fullyEvaluated], ["Acceptées", m.accepted], ["Refusées", m.rejected],
    ["En attente", m.pending], ["Places restantes", Math.max(0, (event.quotaParticipants ?? 0) - m.accepted)],
  ];
  return <section className={styles.container}>
    <header className={styles.header}><div><h1>{event.name}</h1><p>{closed ? "Événement clôturé · Consultation et export" : "Administration de la sélection"}{event.archivedAt ? " · Archivé" : ""}</p></div>
      <div className={styles.actions}>
        <button onClick={() => setConfigurationOpen((value) => !value)}>Configuration</button>
        {!closed && <><button onClick={() => setImportOpen(true)}>Importer un CSV</button><button disabled={busy} onClick={() => setCloseOpen(true)}>Clôturer l’événement</button></>}
        {closed && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/export`, "POST", {})}>Exporter vers Google Sheets</button>}
      </div>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}{notice && <p role="status" className={styles.notice}>{notice}</p>}
    <div className={styles.stats}>{stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <section className={styles.panel}><h2>Progression des évaluations</h2><p>Seules les participations actives comptent dans la progression. Les anciennes évaluations restent dans l’historique.</p>
      {[['RH', m.rhCompleted, m.rhRequired], ['Technique', m.techCompleted, m.techRequired]].map(([label, done, required]) => <label key={label}>{label} : {done} / {required}<progress value={Number(done)} max={Number(required) || 1} /></label>)}
    </section>
    {configurationOpen && <form className={styles.panel} onSubmit={(e) => { e.preventDefault(); void mutate(`/api/events/${eventId}`, "PATCH", { ...form, permissions }); }}>
      <h2>Configuration de l’événement</h2>
      <fieldset disabled={closed || busy} className={styles.formGrid}>
        <label>Nom<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Maximum de participants<input type="number" min="1" required value={form.quotaParticipants} onChange={(e) => setForm({ ...form, quotaParticipants: Number(e.target.value) })} /></label>
        <label>Évaluations RH par candidat<input type="number" min="0" required value={form.nbEvalRh} onChange={(e) => setForm({ ...form, nbEvalRh: Number(e.target.value) })} /></label>
        <label>Évaluations techniques par candidat<input type="number" min="0" required value={form.nbEvalTechnique} onChange={(e) => setForm({ ...form, nbEvalTechnique: Number(e.target.value) })} /></label>
        <label>Google Sheet initial<input type="url" value={form.googleSheetUrl} placeholder="https://docs.google.com/spreadsheets/d/…" onChange={(e) => setForm({ ...form, googleSheetUrl: e.target.value })} /></label>
        <label>Description<textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      </fieldset>
      <h3>Informations autorisées par type</h3><p>Décochez tous les champs pour ne communiquer aucune donnée de profil à ce type.</p>
      <div className={styles.policyGrid}>{["RH", "Technique"].map((type) => <fieldset disabled={closed || busy} key={type}><legend>{type}</legend>{data.fields.map((field) => <label className={styles.checkbox} key={field}><input type="checkbox" checked={permissions[type]?.includes(field) ?? false} onChange={(e) => setPermissions({ ...permissions, [type]: e.target.checked ? [...permissions[type], field] : permissions[type].filter((key) => key !== field) })} />{fieldLabels[field] ?? field.replaceAll("_", " ")}</label>)}</fieldset>)}</div>
      {!closed && <button disabled={busy} type="submit">Enregistrer la configuration</button>}
    </form>}
    <section className={styles.panel}>
      <div className={styles.header}><h2>Affectations et sélecteurs</h2><div className={styles.actions}><Link href={`/events/${eventId}/selectors`}>Gérer les sélecteurs</Link>{!closed && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/assignments`, "POST", {})}>Compléter les affectations</button>}</div></div>
      <p role={m.missingRh + m.missingTechnique ? "status" : undefined}>{m.missingRh + m.missingTechnique ? `Capacité insuffisante : ${m.missingRh} affectations RH et ${m.missingTechnique} techniques manquantes. Ajoutez des sélecteurs ou augmentez leur capacité.` : "Tous les postes d’évaluation sont affectés."}</p>
      <div className={styles.scroll}><table><thead><tr><th>Sélecteur</th><th>Type</th><th>Progression</th><th>Capacité</th></tr></thead><tbody>{data.selectors.map((selector) => {
        return <tr key={selector.id}><td>{selector.user.fullName || selector.user.email}</td><td>{selector.selectorType}</td><td>{selector.reviewedCount} / {selector.assignedCount}</td><td>
          <form onSubmit={(e) => { e.preventDefault(); const input = new FormData(e.currentTarget); void mutate(`/api/events/${eventId}/selectors/${selector.id}`, "PATCH", { targetCandidates: Number(input.get("capacity")) }); }}><input aria-label={`Capacité de ${selector.user.fullName || selector.user.email}`} name="capacity" key={selector.targetCandidates} type="number" min="1" defaultValue={selector.targetCandidates} disabled={closed || busy} />{!closed && <button disabled={busy}>Appliquer</button>}</form>
        </td></tr>;
      })}</tbody></table></div>
    </section>
    <section className={styles.panel}><div className={styles.header}><h2>Suivi par candidature</h2><Link href={`/events/${eventId}/candidatures`}>Décisions finales</Link></div>
      <div className={styles.scroll}><table><thead><tr><th>Candidat</th><th>RH</th><th>Technique</th><th>Total</th><th>Affectations RH / Technique</th><th>Source CSV</th></tr></thead><tbody>{data.coverage.map((candidate) => <tr key={candidate.id}>
        <td><Link href={`/events/${eventId}/candidatures/${candidate.id}`}>{candidate.name || `#${candidate.id}`}</Link></td><td>{candidate.rhCompleted}/{candidate.rhRequired}</td><td>{candidate.techniqueCompleted}/{candidate.techniqueRequired}</td><td>{candidate.rhCompleted + candidate.techniqueCompleted}/{candidate.rhRequired + candidate.techniqueRequired}</td><td>{candidate.rhAssigned} / {candidate.techniqueAssigned}</td><td>{candidate.source ? `${candidate.source.filename} · Enregistrement ${candidate.source.row} (en-tête = 1)` : "Import historique — correspondance source inconnue"}</td>
      </tr>)}</tbody></table></div>
    </section>
    {!!data.exports.length && <section className={styles.panel}><h2>Historique des exports</h2>{data.exports.map((item) => <div className={styles.exportRow} key={item.id}><span>{item.destination === "sheets" ? item.sheetTabName : "CSV"} · {item.nbCandidatesExported} candidats · {item.status}</span>
      {item.destination === "sheets" && item.status === "completed" && <a target="_blank" rel="noreferrer" href={`https://docs.google.com/spreadsheets/d/${item.spreadsheetId}/edit#gid=${item.sheetId}`}>Ouvrir l’onglet</a>}
      {item.destination === "sheets" && item.status !== "completed" && <button disabled={busy} onClick={() => void mutate(`/api/events/${eventId}/export`, "POST", { exportId: item.id })}>Réessayer cet export</button>}{item.error && <p className={styles.error}>{item.error}</p>}
    </div>)}</section>}
    {importOpen && <CsvImportModal eventId={eventId} userRole="SUPER_ADMIN" onClose={() => setImportOpen(false)} onImportComplete={refresh} />}
    <CloseEventModal isOpen={closeOpen} eventId={eventId} eventName={event.name} onClose={() => { setCloseOpen(false); refresh(); }} />
  </section>;
}
