"use client";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import styles from "@/app/events/[id]/selectorDashboard.module.css";
interface CandidateSummary {
  id: number;
  nom: string;
  prenom: string;
  evaluations?: Array<{ selectorType: string; decision: string | null }>;
}
export function SelectorDashboardView({
  eventId,
  eventName,
  candidates,
}: {
  eventId: number;
  eventName: string;
  candidates: CandidateSummary[];
}) {
  const { user } = useAuth();
  const type = user?.role === "SELECTOR_RH" ? "RH" : "Technique";
  const decisions = candidates.map((c) =>
    (c.evaluations ?? []).find((e) => e.selectorType === type && e.decision),
  ).filter((e) => e !== undefined);
  const reviewed = candidates.filter((c) =>
    c.evaluations?.some((e) => e.selectorType === type && e.decision),
  ).length;
  const progress = candidates.length
    ? Math.round((reviewed / candidates.length) * 100)
    : 0;
  const toReview = candidates.filter((c) => !c.evaluations?.some((e) => e.selectorType === type && e.decision));
  const stats = [
    ["Assignées", candidates.length],
    ["Évaluées", reviewed],
    ["Restantes", candidates.length - reviewed],
    ["Progression", `${progress}%`],
  ];
  return (
    <div className={styles.dashboardContainer}>
      <h1 className={styles.pageTitle}>{eventName}</h1>
      <div className={styles.statsRow}>
        {stats.map(([label, value], index) => (
          <div className={`${styles.statCard} ${[styles.cardGreen, styles.cardAmber, styles.cardCrimson, styles.cardTeal][index]}`} key={label}>
            <span className={styles.statCardTitle}>{label}</span>
            <div className={styles.statCardValue}>{value}</div>
          </div>
        ))}
      </div>
      <div className={styles.contentCard}>
        <h2 className={styles.cardTitle}>Mes décisions</h2>
        <p>
          Acceptées :{" "}
          {decisions.filter((e) => e.decision === "accepter").length}
        </p>
        <p>
          Refusées : {decisions.filter((e) => e.decision === "rejeter").length}
        </p>
        <p>
          En attente :{" "}
          {decisions.filter((e) => e.decision === "en_attente").length}
        </p>
      </div>
      <div className={styles.candidaturesFullCard}>
        <h2 className={styles.cardTitle}>Mes candidatures</h2>
        {!toReview.length && <p>Toutes vos candidatures ont été évaluées.</p>}
        {toReview.slice(0, 5).map((c) => (
          <div key={c.id} className={styles.candidateItemRow}>
            <span>
              {c.prenom} {c.nom}
            </span>
            <Link href={`/events/${eventId}/candidatures/${c.id}`}>
              Évaluer le dossier
            </Link>
          </div>
        ))}
        <Link
          href={`/events/${eventId}/candidatures`}
          className={styles.viewMoreBtn}
        >
          Voir mes candidatures
        </Link>
      </div>
    </div>
  );
}
