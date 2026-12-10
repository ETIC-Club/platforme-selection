"use client";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import type { LogItem } from "@/services/dataService";
import styles from "@/components/eventManagement.module.css";
import ui from "./logs.module.css";
import { TableRowsSkeleton } from "@/components/Skeleton";

const actionNames: Record<string, string> = {
  LOGIN: "Connexion", LOGOUT: "Déconnexion", CREATE_EVENT: "Événement créé", UPDATE_EVENT: "Événement modifié",
  ARCHIVE_EVENT: "Événement archivé", CLOSE_EVENT: "Événement clôturé", IMPORT_CANDIDATES: "Import CSV",
  CREATE_SELECTOR: "Sélecteur ajouté", UPDATE_SELECTOR: "Sélecteur modifié", REACTIVATE_SELECTOR: "Sélecteur réactivé",
  CLAIM_CANDIDATE: "Candidature réservée", REMOVE_SELECTOR: "Sélecteur retiré", ASSIGN_CANDIDATE: "Candidature affectée", UNASSIGN_CANDIDATE: "Affectation retirée", RESET_CAPACITY: "Capacités automatiques", SUBMIT_EVALUATION: "Évaluation enregistrée",
  UPDATE_EVALUATION: "Évaluation modifiée", FINAL_DECISION: "Décision finale", EXPORT_CSV: "Export CSV", EXPORT_SHEETS: "Export Google Sheets",
  CREATE_USER: "Utilisateur créé", UPDATE_USER: "Utilisateur modifié", DEACTIVATE_USER: "Utilisateur désactivé",
};
const detailNames: Record<string, string> = { candidateId: "Candidature", decision: "Décision", inserted: "Importées", skipped: "Ignorées", failed: "Erreurs", comment: "Commentaire", targetCandidates: "Capacité", selectorType: "Type", filename: "Fichier", count: "Total" };
const decisionNames: Record<string, string> = { accepter: "Acceptée", rejeter: "Refusée", en_attente: "En attente", accepte: "Acceptée", refuse: "Refusée" };
function readableDetails(details: string) {
  try {
    const parsed: unknown = JSON.parse(details);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return details;
    return Object.entries(parsed).map(([key, value]) => {
      const label = detailNames[key] ?? key.replace(/([A-Z])/g, " $1");
      const text = typeof value === "object" ? JSON.stringify(value) : String(value ?? "—");
      return `${label} : ${key === "decision" ? decisionNames[text] ?? text : text}`;
    }).join(" · ") || "—";
  } catch { return details || "—"; }
}

export default function LogsPage() {
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ search, ...(cursor ? { cursor: String(cursor) } : {}) });
    fetch(`/api/logs?${params}`, { signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chargement impossible.");
      if (!controller.signal.aborted) {
        setLogs((rows) => cursor ? [...rows, ...data.logs] : data.logs);
        setNext(data.nextCursor);
        setLoading(false);
      }
    }).catch((err) => {
      if (!controller.signal.aborted) { setError(err.message); setLoading(false); }
    });
    return () => controller.abort();
  }, [search, cursor, refresh]);

  return <DashboardLayout hideSearch>{() => <section className={styles.container}>
    <header className={ui.header}><h1>Historique des actions</h1><p>Connexions, affectations, évaluations et modifications.</p></header>
    <form className={ui.searchBar} role="search" onSubmit={(e) => {
      e.preventDefault(); setError(""); setLoading(true); setSearch(query.trim()); setCursor(null); setRefresh((value) => value + 1);
    }}>
      <label className={ui.searchField}>Rechercher dans les logs
        <span className={ui.inputWrap}><Search size={18} aria-hidden="true" /><input type="search" placeholder="Action, utilisateur ou élément…" value={query} onChange={(e) => setQuery(e.target.value)} /></span>
      </label>
      <button type="submit" disabled={loading}>{loading ? "Recherche…" : "Rechercher"}</button>
    </form>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <section className={styles.panel} aria-busy={loading}>
      <div className={ui.tableHeading}><h2>Journal d’activité</h2><span role="status">{loading ? "Chargement des actions…" : `${logs.length} action${logs.length > 1 ? "s" : ""} affichée${logs.length > 1 ? "s" : ""}`}</span></div>
      <div className={`${styles.scroll} ${ui.tableScroll}`}><table aria-label="Journal d’activité"><thead><tr><th>Date et heure</th><th>Utilisateur</th><th>Action</th><th>Élément</th><th>Détails</th></tr></thead><tbody>
        {loading && !logs.length && <TableRowsSkeleton columns={5} rows={8} label="Chargement du journal…" />}
        {logs.map((log) => <tr key={log.id}><td>{new Date(log.timestamp).toLocaleString("fr-FR")}</td><td><strong>{log.actorName}</strong><span className={ui.actorRole}>{log.actorRole}</span></td><td><span className={ui.actionBadge} title={log.action}>{actionNames[log.action] ?? log.action.replaceAll("_", " ").toLowerCase()}</span></td><td>{log.entityName.replace(/^Event /, "Événement ").replace(/^Evaluation /, "Évaluation ").replace(/^Candidate /, "Candidature ")}</td><td>{readableDetails(log.details)}</td></tr>)}
        {!loading && !error && !logs.length && <tr><td colSpan={5} className={ui.empty}>Aucune action pour cette recherche.</td></tr>}
      </tbody></table></div>
    </section>
    {next && <button className={ui.loadMore} disabled={loading} onClick={() => { setError(""); setLoading(true); setCursor(next); }}>{loading ? "Chargement…" : "Charger les actions précédentes"}</button>}
  </section>}</DashboardLayout>;
}
