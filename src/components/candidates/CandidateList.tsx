"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import type {
  CandidateListItem,
  CandidateStatusFilter,
} from "@/lib/candidates";
import Link from "next/link";
import CustomDropdown from "@/components/CustomDropdown";
import styles from "./CandidateList.module.css";

/**
 * `import styles from './CandidateList.module.css'` gives you an object
 * where each key matches a class name from that file - so `.row` in the
 * CSS becomes `styles.row` here. Then `className={styles.row}` applies it.
 * This is the CSS Modules pattern, and it's why nothing changed about the
 * component's LOGIC below, just which className strings get used.
 */

// Simple deterministic color generator based on name
function getAvatarColor(name: string) {
  const colors = [
    "#0d9488",
    "#e11d48",
    "#2563eb",
    "#16a34a",
    "#d97706",
    "#7c3aed",
    "#c026d3",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

function getInitials(name: string) {
  return (
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase() || "?"
  );
}

interface Props {
  eventId: number;
  status: CandidateStatusFilter;
  initialItems: CandidateListItem[];
  initialNextCursor: number | null;
  initialTotal: number;
  showDecisionControl?: boolean;
  showStatusSwitch?: boolean;
  searchQuery?: string;
  autoFetch?: boolean;
  layoutMode?: "to-review" | "decision-status";
}

function CandidateListContent({
  eventId,
  status: initialStatus,
  initialItems,
  initialNextCursor,
  initialTotal,
  showDecisionControl = false,
  showStatusSwitch = false,
  searchQuery,
  autoFetch = false,
  layoutMode = "to-review",
}: Props) {
  const searchParams = useSearchParams();
  const currentSearch =
    searchQuery !== undefined ? searchQuery : searchParams.get("search") || "";

  const [status, setStatus] = useState<CandidateStatusFilter>(initialStatus);
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [total, setTotal] = useState(initialTotal);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  const [loaded, setLoaded] = useState(!autoFetch);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!autoFetch) return;
    const request = new AbortController();
    controller.current?.abort();
    controller.current = request;
    const query = new URLSearchParams({ status });
    if (currentSearch) query.set("search", currentSearch);
    async function load() {
      try {
        const response = await fetch(
          `/api/events/${eventId}/candidates-paginated?${query}`,
          { signal: request.signal },
        );
        if (!response.ok)
          throw new Error(
            (await response.json()).error || "Chargement impossible.",
          );
        const page = await response.json();
        if (!request.signal.aborted) {
          setItems(page.items);
          setNextCursor(page.nextCursor);
          setTotal(page.totalMatching);
          setError(null); setLoaded(true);
        }
      } catch (err) {
        if (!request.signal.aborted) { setError(err instanceof Error ? err.message : "Erreur réseau."); setLoaded(true); }
      }
    }
    void load();
    return () => request.abort();
  }, [eventId, currentSearch, status, autoFetch]);

  function fetchPage() {
    if (!nextCursor || busy.current) return;
    busy.current = true;
    const request = controller.current;
    startTransition(async () => {
      try {
        const query = new URLSearchParams({
          status,
          cursor: String(nextCursor),
        });
        if (currentSearch) query.set("search", currentSearch);
        const response = await fetch(
          `/api/events/${eventId}/candidates-paginated?${query}`,
          { signal: request?.signal },
        );
        if (!response.ok)
          throw new Error(
            (await response.json()).error || "Chargement impossible.",
          );
        const page = await response.json();
        if (!request?.signal.aborted) {
          setItems((prev) => [
            ...new Map(
              [...prev, ...page.items].map((item) => [item.id, item]),
            ).values(),
          ]);
          setNextCursor(page.nextCursor);
          setTotal(page.totalMatching);
        }
      } catch (err) {
        if (!request?.signal.aborted)
          setError(err instanceof Error ? err.message : "Erreur réseau.");
      } finally {
        busy.current = false;
      }
    });
  }

  function handleStatusSwitch(value: CandidateStatusFilter) {
    setStatus(value);
    const newParams = new URLSearchParams(searchParams.toString());
    newParams.set("status", value);
    router.push(`${pathname}?${newParams.toString()}`);
  }

  async function handleDecisionChange(
    candidateId: number,
    value: "accepted" | "refused" | "pending" | "none",
  ) {
    if (busy.current) return;
    busy.current = true;
    try {
      const response = await fetch(`/api/candidates/${candidateId}/decision`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: value }),
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "Décision non enregistrée.",
        );
      const updated = await response.json();
      setError(null);
      setItems((prev) =>
        status === "all"
          ? prev.map((c) =>
              c.id === candidateId
                ? { ...c, finalStatus: updated.finalStatus }
                : c,
            )
          : prev.filter((c) => c.id !== candidateId),
      );
      if (status !== "all") setTotal((total) => Math.max(0, total - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur réseau.");
    } finally {
      busy.current = false;
    }
  }

  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.controls}>
        {showStatusSwitch && (
          <CustomDropdown
            value={status}
            ariaLabel="Filtrer par décision finale"
            onChange={(val) => handleStatusSwitch(val as CandidateStatusFilter)}
            options={[
              {
                label: "Toutes",
                value: "all",
                color: "#58665f",
                bgColor: "#f0f1f3",
              },
              {
                label: "En attente",
                value: "pending",
                color: "#58665f",
                bgColor: "#f0f1f3",
              },
              {
                label: "Acceptées",
                value: "accepted",
                color: "#146b4d",
                bgColor: "#e5f7ed",
              },
              {
                label: "Refusées",
                value: "refused",
                color: "#C1333F",
                bgColor: "#faeaea",
              },
            ]}
          />
        )}
      </div>

      {!loaded && <p role="status">Chargement des candidatures…</p>}
      {loaded && !error && items.length === 0 && !isPending && (
        <div className={styles.emptyState}>
          No candidates match your search.
        </div>
      )}

      {items.map((c) => {
        const progressPct =
          c.evaluationsRequired > 0
            ? Math.min(
                100,
                (c.evaluationsCompleted / c.evaluationsRequired) * 100,
              )
            : 0;

        return (
          <div key={c.id} className={styles.row}>
            <div
              className={styles.avatar}
              style={{ backgroundColor: getAvatarColor(c.fullName) }}
            >
              {getInitials(c.fullName)}
            </div>

            <div className={styles.identity}>
              <strong>{c.fullName}</strong>
              <div style={{ fontSize: "12px", color: "#6B7280" }}>
                {c.email}
              </div>
              {c.extraLine && (
                <div style={{ fontSize: "12px", color: "#6B7280" }}>
                  {c.extraLine}
                </div>
              )}
            </div>

            {layoutMode === "to-review" ? (
              // This represents the "To be reviewed" page Layout
              <>
                <div className={styles.progressAndCommentsWrap}>
                  <div className={styles.progressBar}>
                    {progressPct > 0 && (
                      <div
                        className={styles.progressFill}
                        style={{ width: `${progressPct}%` }}
                      >
                        <span className={styles.progressTextFill}>
                          {c.evaluationsCompleted}/{c.evaluationsRequired}
                        </span>
                      </div>
                    )}
                    {progressPct === 0 && (
                      <span className={styles.progressTextEmpty}>
                        {c.evaluationsCompleted}/{c.evaluationsRequired}
                      </span>
                    )}
                  </div>
                  <div className={styles.commentsTextUnderBar}>
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ color: "#9CA3AF" }}
                    >
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                    <span>{c.commentCount} commentaires</span>
                  </div>
                </div>

                {showDecisionControl ? (
                  <CustomDropdown
                    className={styles.decisionDropdown}
                    value={
                      c.finalStatus === null
                        ? "none"
                        : c.finalStatus === "accepte"
                          ? "accepted"
                          : c.finalStatus === "refuse"
                            ? "refused"
                            : "pending"
                    }
                    placeholder="Décision finale"
                    ariaLabel={`Décision finale pour ${c.fullName}`}
                    onChange={(val) =>
                      handleDecisionChange(
                        c.id,
                        val as "accepted" | "refused" | "pending" | "none",
                      )
                    }
                    options={[
                      {
                        label: "En attente",
                        value: "pending",
                        color: "#58665f",
                        bgColor: "#f0f1f3",
                      },
                      {
                        label: "Acceptée",
                        value: "accepted",
                        color: "#146b4d",
                        bgColor: "#e5f7ed",
                      },
                      {
                        label: "Refusée",
                        value: "refused",
                        color: "#C1333F",
                        bgColor: "#faeaea",
                      },
                    ]}
                  />
                ) : (
                  <div style={{ flex: "0 0 150px" }} />
                )}
              </>
            ) : (
              // This represents the "Decision status" page Layout
              <>
                <div className={styles.commentsDecisionPage}>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ color: "#9CA3AF" }}
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                  </svg>
                  <span>Commentaires</span>
                </div>

                {!c.finalStatus || c.finalStatus === "en_attente" ? (
                  <span className={`${styles.badge} ${styles.badgePending}`}>
                    • En attente
                  </span>
                ) : (
                  <span
                    className={`${styles.badge} ${
                      c.finalStatus === "accepte"
                        ? styles.badgeAccepte
                        : styles.badgeRefuse
                    }`}
                  >
                    {c.finalStatus === "accepte" ? (
                      <>
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ marginRight: "4px" }}
                        >
                          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                          <polyline points="22 4 12 14.01 9 11.01"></polyline>
                        </svg>
                        Accepted
                      </>
                    ) : (
                      "✕ Refusée"
                    )}
                  </span>
                )}
              </>
            )}

            <Link
              className={styles.arrowButton}
              aria-label="Voir le dossier"
              href={`/events/${eventId}/candidatures/${c.id}`}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="7" y1="17" x2="17" y2="7"></line>
                <polyline points="7 7 17 7 17 17"></polyline>
              </svg>
            </Link>
          </div>
        );
      })}

      {nextCursor && (
        <button
          className={styles.showMoreButton}
          disabled={isPending}
          onClick={fetchPage}
        >
          Afficher plus ({Math.max(total - items.length, 0)} restantes)
        </button>
      )}
    </div>
  );
}

export function CandidateList(props: Props) {
  const params = useSearchParams();
  return (
    <CandidateListContent
      key={`${props.eventId}:${props.status}:${props.searchQuery ?? params.get("search") ?? ""}`}
      {...props}
    />
  );
}
