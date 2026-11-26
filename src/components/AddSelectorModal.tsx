"use client";

import { Dialog } from "@/components/Dialog";

import React, { useState, useRef, useEffect, useMemo } from "react";
import styles from "./AddSelectorModal.module.css";

// ────────────────────────────────────────────────────────────────
// AddSelectorModal — Add a selector to an event via
// POST /api/events/[id]/selectors
//
// Clean, streamlined flow:
//   - Filter by type: Tous (DEV & RH), DEV, RH
//   - Search by name OR by email
//   - Automatically excludes users already assigned to this event
//   - Automatically maps selector role (RH or Technique) from user
//   - Several selectors can be picked in one go; they are added one after
//     another so a failure for one user never blocks the others
// ────────────────────────────────────────────────────────────────

interface EventOption {
  id: number;
  name: string;
}

interface UserOption {
  id: number;
  name: string;
  email: string;
  role: string;
  roleType: string;
}

interface AddSelectorModalProps {
  eventId?: number;
  existingSelectorUserIds?: number[];
  existingSelectorEmails?: string[];
  onClose: () => void;
  /** Called after at least one selector was added, with how many succeeded. */
  onSelectorAdded: (count: number) => void;
}

type RoleFilter = "all" | "dev" | "rh";

const isRhUser = (u: UserOption) =>
  u.roleType === "selector_rh" || u.role.toLowerCase().includes("rh");

export function AddSelectorModal({
  eventId: fixedEventId,
  existingSelectorUserIds = [],
  existingSelectorEmails = [],
  onClose,
  onSelectorAdded,
}: AddSelectorModalProps) {
  const [selectedEventId, setSelectedEventId] = useState<number | null>(
    fixedEventId ?? null,
  );
  const [events, setEvents] = useState<EventOption[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(!fixedEventId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // ── User search & filter state ──────────────────────────────
  const [allUsers, setAllUsers] = useState<UserOption[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedUsers, setSelectedUsers] = useState<UserOption[]>([]);
  const [targetCandidates, setTargetCandidates] = useState<string>(""); // empty = automatic

  const comboboxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [submitting, onClose]);

  // Click outside combobox to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        comboboxRef.current &&
        !comboboxRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch events if not provided (global /selectors mode)
  useEffect(() => {
    if (fixedEventId) return;

    let isMounted = true;
    async function loadEvents() {
      try {
        const res = await fetch("/api/events");
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.events) {
            const list: EventOption[] = data.events.map(
              (e: { id: number; name: string }) => ({
                id: e.id,
                name: e.name,
              }),
            );
            setEvents(list);
            if (list.length > 0 && selectedEventId === null) {
              setSelectedEventId(list[0].id);
            }
          }
        }
      } catch {
        // silently handle
      } finally {
        if (isMounted) setLoadingEvents(false);
      }
    }

    loadEvents();
    return () => {
      isMounted = false;
    };
  }, [fixedEventId, selectedEventId]);

  // Pre-load all available users on modal open for instant filtering
  useEffect(() => {
    let isMounted = true;
    async function loadUsers() {
      setLoadingUsers(true);
      try {
        const res = await fetch("/api/users");
        if (res.ok) {
          const data = await res.json();
          const list: UserOption[] = Array.isArray(data)
            ? data
            : data.users || [];
          if (isMounted) {
            setAllUsers(list);
          }
        }
      } catch {
        // silently fallback
      } finally {
        if (isMounted) setLoadingUsers(false);
      }
    }

    loadUsers();
    return () => {
      isMounted = false;
    };
  }, []);

  // Normalized list of existing selector emails for fast lookup
  const normalizedExistingEmails = useMemo(() => {
    return new Set(existingSelectorEmails.map((e) => e.toLowerCase().trim()));
  }, [existingSelectorEmails]);

  const existingUserIdsSet = useMemo(() => {
    return new Set(existingSelectorUserIds);
  }, [existingSelectorUserIds]);

  // Filter users: exclude existing selectors in this event + apply role & search query
  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const pickedIds = new Set(selectedUsers.map((u) => u.id));

    return allUsers.filter((u) => {
      if (u.roleType === "admin") return false;
      // Already picked in this modal: shown in the list below, not suggested again
      if (pickedIds.has(u.id)) return false;
      // 1. DO NOT DISPLAY people that are already in the event
      if (existingUserIdsSet.has(u.id)) return false;
      if (normalizedExistingEmails.has(u.email.toLowerCase().trim()))
        return false;

      // 2. Role filter check (All, DEV, RH)
      if (roleFilter === "dev") {
        const isDev =
          u.roleType === "selector_dev" || u.role.toLowerCase().includes("dev");
        if (!isDev) return false;
      } else if (roleFilter === "rh") {
        const isRh =
          u.roleType === "selector_rh" || u.role.toLowerCase().includes("rh");
        if (!isRh) return false;
      }

      // 3. Search query check (matches name OR email)
      if (!q) return true;
      const matchName = u.name.toLowerCase().includes(q);
      const matchEmail = u.email.toLowerCase().includes(q);
      return matchName || matchEmail;
    });
  }, [
    allUsers,
    existingUserIdsSet,
    normalizedExistingEmails,
    roleFilter,
    searchQuery,
    selectedUsers,
  ]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setShowDropdown(true);
    setHighlightedIndex(-1);
  };

  // Picking a user keeps the search open so the next one can be chosen right away.
  const handleSelectUser = (user: UserOption) => {
    setSelectedUsers((current) =>
      current.some((u) => u.id === user.id) ? current : [...current, user],
    );
    setSearchQuery("");
    setShowDropdown(true);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleRemoveSelected = (userId: number) => {
    setSelectedUsers((current) => current.filter((u) => u.id !== userId));
  };

  // Adds every user currently matching the type filter and search text.
  const handleSelectAllResults = () => {
    setSelectedUsers((current) => [
      ...current,
      ...filteredUsers.filter((u) => !current.some((c) => c.id === u.id)),
    ]);
    setSearchQuery("");
    setShowDropdown(false);
    setHighlightedIndex(-1);
  };

  const handleComboKeyDown = (e: React.KeyboardEvent) => {
    if (!showDropdown || filteredUsers.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredUsers.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredUsers.length - 1,
      );
    } else if (e.key === "Enter" && highlightedIndex >= 0) {
      e.preventDefault();
      handleSelectUser(filteredUsers[highlightedIndex]);
    } else if (e.key === "Escape") {
      setShowDropdown(false);
    }
  };

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current && !submitting) onClose();
  };

  const getInitials = (name: string | null, em: string): string => {
    const src = name || em;
    return src
      .split(/[\s@]/)
      .map((n) => n[0])
      .filter(Boolean)
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  const highlightMatch = (text: string, q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return text;
    const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <strong style={{ color: "#0bb29e" }}>
          {text.slice(idx, idx + trimmed.length)}
        </strong>
        {text.slice(idx + trimmed.length)}
      </>
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const targetEventId = fixedEventId ?? selectedEventId;
    if (!targetEventId) {
      setError("Veuillez sélectionner un événement.");
      return;
    }

    if (selectedUsers.length === 0) {
      setError("Veuillez sélectionner au moins un utilisateur dans la liste.");
      return;
    }

    const quota = targetCandidates.trim() === "" ? null : Number(targetCandidates);
    if (quota !== null && (!Number.isInteger(quota) || quota <= 0)) {
      setError(
        "La capacité doit être un nombre entier d’au moins 1, ou vide (automatique).",
      );
      return;
    }

    setSubmitting(true);
    // One request per selector, in order: each one re-balances the assignments
    // under the event lock, and a failure for one user must not stop the others.
    const failures: Array<{ user: UserOption; message: string }> = [];
    let added = 0;
    for (const user of selectedUsers) {
      try {
        const res = await fetch(`/api/events/${targetEventId}/selectors`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: user.email,
            fullName: user.name || undefined,
            // Selector type is derived from the user's role.
            selectorType: isRhUser(user) ? "RH" : "Technique",
            targetCandidates: quota,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) added++;
        else
          failures.push({
            user,
            message: data.error || `Erreur serveur (${res.status}).`,
          });
      } catch {
        failures.push({
          user,
          message: "Erreur réseau. Vérifiez votre connexion et réessayez.",
        });
      }
    }
    setSubmitting(false);

    if (added > 0) onSelectorAdded(added);
    if (failures.length === 0) {
      onClose();
      return;
    }
    // Keep only the users that failed so the admin can fix and retry them.
    setSelectedUsers(failures.map((f) => f.user));
    setError(
      (added > 0
        ? `${added} sélecteur${added > 1 ? "s ajoutés" : " ajouté"}. Échec pour :\n`
        : "") +
        failures.map((f) => `• ${f.user.name || f.user.email} : ${f.message}`).join("\n"),
    );
  };

  return (
    <Dialog onDismiss={onClose} busy={submitting} aria-label="Ajouter un sélecteur"
      className={`${styles.overlay} ${styles.overlayOpen}`}
      ref={overlayRef}
      onClick={handleOverlayClick}
    >
      <div
        className={`${styles.modal} ${styles.modalOpen}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Fermer"
          disabled={submitting}
        >
          ✕
        </button>

        <h2>Ajouter un sélecteur</h2>

        <form onSubmit={handleSubmit}>
          {/* Event picker — only shown when no fixed eventId */}
          {!fixedEventId && (
            <div className={styles.field}>
              <label>Événement *</label>
              {loadingEvents ? (
                <div
                  style={{
                    fontSize: "13px",
                    color: "#8C8F8E",
                    padding: "10px 0",
                  }}
                >
                  Chargement des événements...
                </div>
              ) : events.length === 0 ? (
                <div
                  style={{
                    fontSize: "13px",
                    color: "#8C8F8E",
                    padding: "10px 0",
                  }}
                >
                  Aucun événement trouvé. Créez-en un d&apos;abord.
                </div>
              ) : (
                <select
                  value={selectedEventId ?? ""}
                  onChange={(e) => setSelectedEventId(Number(e.target.value))}
                  required
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* ── Type Filter Pills: All / DEV / RH ──────────────── */}
          <div className={styles.field}>
            <label>Filtrer par type</label>
            <div className={styles.roleFilterRow}>
              <button
                type="button"
                className={`${styles.filterPill} ${
                  roleFilter === "all" ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  setRoleFilter("all");
                  setShowDropdown(true);
                }}
              >
                Tous (DEV & RH)
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${
                  roleFilter === "dev" ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  setRoleFilter("dev");
                  setShowDropdown(true);
                }}
              >
                DEV
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${
                  roleFilter === "rh" ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  setRoleFilter("rh");
                  setShowDropdown(true);
                }}
              >
                RH
              </button>
            </div>
          </div>

          {/* ── Searchable Combobox: By Name or Email ──────────── */}
          <div className={styles.field}>
            <label>Rechercher des utilisateurs (par nom ou email) *</label>
            <div className={styles.comboboxWrapper} ref={comboboxRef}>
              <div className={styles.comboboxInputRow}>
                <input
                  ref={inputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onFocus={() => setShowDropdown(true)}
                  onKeyDown={handleComboKeyDown}
                  placeholder="Tapez un nom ou un email..."
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showDropdown}
                  aria-controls="selector-user-options"
                  aria-autocomplete="list"
                  disabled={submitting}
                />
                {loadingUsers && (
                  <div className={styles.comboboxSpinner}>
                    <span
                      className={styles.spinner}
                      style={{ width: 14, height: 14, borderWidth: "2px" }}
                    />
                  </div>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    className={styles.comboboxClearBtn}
                    onClick={() => {
                      setSearchQuery("");
                      setShowDropdown(false);
                      inputRef.current?.focus();
                    }}
                    aria-label="Effacer la recherche"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Suggestions Dropdown */}
              {showDropdown && filteredUsers.length > 0 && (
                <ul
                  id="selector-user-options"
                  className={styles.comboboxDropdown}
                  role="listbox"
                >
                  {filteredUsers.map((user, idx) => {
                    const isRh =
                      user.roleType === "selector_rh" ||
                      user.role.toLowerCase().includes("rh");
                    const isAdmin = user.role === "Admin";

                    return (
                      <li
                        key={user.id}
                        className={`${styles.comboboxOption} ${
                          idx === highlightedIndex
                            ? styles.comboboxOptionHighlighted
                            : ""
                        }`}
                        onClick={() => handleSelectUser(user)}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        role="option"
                        aria-selected={idx === highlightedIndex}
                      >
                        <div className={styles.comboboxOptionAvatar}>
                          {getInitials(user.name, user.email)}
                        </div>
                        <div className={styles.comboboxOptionInfo}>
                          <span className={styles.comboboxOptionName}>
                            {highlightMatch(
                              user.name || user.email,
                              searchQuery,
                            )}
                          </span>
                          {user.name && (
                            <span className={styles.comboboxOptionEmail}>
                              {highlightMatch(user.email, searchQuery)}
                            </span>
                          )}
                        </div>

                        <span
                          className={`${styles.optionRoleBadge} ${
                            isAdmin
                              ? styles.optionRoleAdmin
                              : isRh
                                ? styles.optionRoleRh
                                : styles.optionRoleDev
                          }`}
                        >
                          {isAdmin ? "Admin" : isRh ? "RH" : "DEV"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {showDropdown &&
                filteredUsers.length === 0 &&
                !loadingUsers && (
                  <div
                    className={styles.comboboxDropdown}
                    style={{
                      padding: "14px 16px",
                      color: "#6b7280",
                      fontSize: "13px",
                    }}
                  >
                    {searchQuery
                      ? "Aucun utilisateur disponible trouvé."
                      : "Tous les utilisateurs de ce type sont déjà ajoutés à cet événement."}
                  </div>
                )}
            </div>
          </div>

          {filteredUsers.length > 1 && (
            <button
              type="button"
              className={styles.linkButton}
              onClick={handleSelectAllResults}
              disabled={submitting}
            >
              Sélectionner tous les résultats ({filteredUsers.length})
            </button>
          )}

          {/* Selected users (several can be added at once) */}
          {selectedUsers.length > 0 && (
            <div className={styles.field}>
              <div className={styles.selectedHeader}>
                <label>
                  {selectedUsers.length} sélecteur
                  {selectedUsers.length > 1 ? "s" : ""} sélectionné
                  {selectedUsers.length > 1 ? "s" : ""}
                </label>
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => setSelectedUsers([])}
                  disabled={submitting}
                >
                  Tout retirer
                </button>
              </div>
              <ul className={styles.selectedList} aria-label="Sélecteurs à ajouter">
                {selectedUsers.map((user) => {
                  const isRh = isRhUser(user);
                  return (
                    <li key={user.id} className={styles.selectedUserCard}>
                      <div className={styles.comboboxOptionAvatar}>
                        {getInitials(user.name, user.email)}
                      </div>
                      <div className={styles.selectedUserInfo}>
                        <span className={styles.selectedUserName}>
                          {user.name || user.email}
                        </span>
                        <span className={styles.selectedUserEmail}>
                          {user.email}
                        </span>
                      </div>
                      <span
                        className={`${styles.optionRoleBadge} ${
                          isRh ? styles.optionRoleRh : styles.optionRoleDev
                        }`}
                      >
                        {isRh ? "RH" : "DEV"}
                      </span>
                      <button
                        type="button"
                        className={styles.unselectBtn}
                        onClick={() => handleRemoveSelected(user.id)}
                        disabled={submitting}
                        title="Retirer de la sélection"
                        aria-label={`Retirer ${user.name || user.email}`}
                      >
                        ✕
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* ── Nombre de candidats à évaluer (Quota) ──────────── */}
          <div className={styles.field}>
            <label htmlFor="targetCandidatesInput">
              Capacité maximale par sélecteur (optionnel)
            </label>
            <input
              id="targetCandidatesInput"
              type="number"
              min={1}
              max={9999}
              value={targetCandidates}
              onChange={(e) => setTargetCandidates(e.target.value)}
              placeholder="Automatique"
              disabled={submitting}
            />
            <span className={styles.fieldHelper}>
              Laissez vide (recommandé) pour répartir automatiquement toutes les
              candidatures entre les sélecteurs.
            </span>
          </div>

          {error && (
            <div className={styles.errorBanner} role="alert" style={{ whiteSpace: "pre-line" }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            className={styles.submitButton}
            disabled={submitting || selectedUsers.length === 0}
          >
            {submitting ? (
              <>
                <span className={styles.spinner} />
                <span>Ajout en cours...</span>
              </>
            ) : selectedUsers.length === 1 ? (
              <span>
                Ajouter {selectedUsers[0].name || selectedUsers[0].email}
              </span>
            ) : selectedUsers.length > 1 ? (
              <span>Ajouter {selectedUsers.length} sélecteurs</span>
            ) : (
              <span>Sélectionnez au moins un utilisateur</span>
            )}
          </button>
        </form>
      </div>
    </Dialog>
  );
}

export default AddSelectorModal;
