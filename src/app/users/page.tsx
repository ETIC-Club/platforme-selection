"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Modal, modalStyles as modal } from "@/components/Modal";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DashboardLayout } from "@/components/DashboardLayout";
import AddUserModal from "../admin/users/AddUserModal";
import EditUserModal from "./EditUserModal";
import styles from "../admin/users/users.module.css";
import { ListSkeleton, TableRowsSkeleton } from "@/components/Skeleton";

type User = {
  id: string;
  name: string;
  email: string;
  joined: string;
  events: number;
  candidates: number;
  role: string;
  roleType: string;
};

const USERS_PER_PAGE = 10;

export default function UsersPage() {
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);

  const [isEditUserOpen, setIsEditUserOpen] = useState(false);

  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  const [users, setUsers] = useState<User[]>([]);

  const [activeFilter, setActiveFilter] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const toggleMenu = (userId: string, trigger: HTMLButtonElement) => {
    if (openMenuId === userId) { setOpenMenuId(null); return; }
    const rect = trigger.getBoundingClientRect();
    menuTrigger.current = trigger;
    setMenuPosition({ left: Math.max(12, Math.min(rect.right - 180, window.innerWidth - 192)), top: rect.bottom + 160 > window.innerHeight ? Math.max(12, rect.top - 154) : rect.bottom + 6 });
    setOpenMenuId(userId);
  };
  useEffect(() => {
    if (openMenuId === null) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const dismiss = () => setOpenMenuId(null);
    const pointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !menuTrigger.current?.contains(event.target as Node)) dismiss();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { dismiss(); menuTrigger.current?.focus(); }
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
        event.preventDefault(); items[next]?.focus();
      }
      if (event.key === "Tab") dismiss();
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", keyboard);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", pointer); document.removeEventListener("keydown", keyboard);
      window.removeEventListener("resize", dismiss); window.removeEventListener("scroll", dismiss, true);
    };
  }, [openMenuId]);

  const refreshUsers = async () => {
    try {
      const response = await fetch("/api/users");

      if (!response.ok) {
        throw new Error("Impossible de charger les utilisateurs.");
      }

      const data = await response.json();

      setUsers(data);
    } catch (error) {
      console.error("Error loading users:", error);
      alert("Impossible de charger les utilisateurs.");
    }
  };

  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleEditUser = (user: User) => {
    setSelectedUser(user);
    setOpenMenuId(null);
    setIsEditUserOpen(true);
  };

  const handleViewDetails = (user: User) => {
    setSelectedUser(user);
    setOpenMenuId(null);
    setIsDetailsOpen(true);
  };

  // Opens the confirmation popup; nothing is deleted yet.
  const handleDeleteUser = (user: User) => {
    setOpenMenuId(null);
    setDeleteError("");
    setUserToDelete(user);
  };

  const confirmDeleteUser = async () => {
    if (!userToDelete || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/users?id=${userToDelete.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setDeleteError(data.error || "Impossible de désactiver le compte.");
        return;
      }

      if (selectedUser?.id === userToDelete.id) {
        setSelectedUser(null);
        setIsDetailsOpen(false);
        setIsEditUserOpen(false);
      }

      setUserToDelete(null);
      await refreshUsers();
    } catch {
      setDeleteError("Une erreur est survenue lors de la désactivation.");
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/users")
      .then(async (response) => {
        if (!response.ok) throw new Error("Impossible de charger les utilisateurs.");
        const data = await response.json();
        if (active) setUsers(data);
      })
      .catch((error) => { if (active) setLoadError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
    };
  }, []);

  const handleFilterChange = (filter: string) => {
    setActiveFilter(filter);
    setCurrentPage(1);
  };

  const getRoleBadgeClass = (user: User) => {
    const roleType = (user.roleType || "").toLowerCase();
    const role = (user.role || "").toLowerCase();

    if (roleType === "admin" || role.includes("admin")) {
      return styles.adminRole;
    }
    if (roleType === "selector_rh" || role.includes("rh")) {
      return styles.rhRole;
    }
    if (
      roleType === "selector_dev" ||
      roleType === "dev" ||
      role.includes("dev")
    ) {
      return styles.devRole;
    }
    return styles.selectorRole;
  };

  return (
    <DashboardLayout>
      {({ searchQuery }) => {
        const filteredUsers = users.filter((user) => {
          const roleType = (user.roleType || "").toLowerCase();
          const role = (user.role || "").toLowerCase();

          const matchesRole =
            activeFilter === "All" ||
            (activeFilter === "Admins" &&
              (roleType === "admin" || role.includes("admin"))) ||
            (activeFilter === "RH" &&
              (roleType === "selector_rh" || role.includes("rh"))) ||
            (activeFilter === "Devs" &&
              (roleType === "selector_dev" ||
                roleType === "dev" ||
                role.includes("dev"))) ||
            (activeFilter === "Selectors" &&
              (roleType.includes("selector") || role.includes("sélecteur")));

          const search = searchQuery.trim().toLowerCase();

          const matchesSearch =
            !search ||
            user.name.toLowerCase().includes(search) ||
            user.email.toLowerCase().includes(search) ||
            user.role.toLowerCase().includes(search);

          return matchesRole && matchesSearch;
        });

        const totalPages = Math.max(
          1,
          Math.ceil(filteredUsers.length / USERS_PER_PAGE),
        );

        const safeCurrentPage = Math.min(currentPage, totalPages);

        const startIndex = (safeCurrentPage - 1) * USERS_PER_PAGE;

        const paginatedUsers = filteredUsers.slice(
          startIndex,
          startIndex + USERS_PER_PAGE,
        );

        const goToPreviousPage = () => {
          setCurrentPage((page) => Math.max(1, page - 1));
        };

        const goToNextPage = () => {
          setCurrentPage((page) => Math.min(totalPages, page + 1));
        };

        return (
          <div className={styles.mainContent}>
            {/* HEADER */}
            <div className={styles.pageHeader}>
              <div>
                <h1>Utilisateurs</h1>
              </div>

              <button
                type="button"
                className={styles.addButton}
                onClick={() => setIsAddUserOpen(true)}
              >
                <span aria-hidden="true">+</span>
                AJOUTER
              </button>
            </div>

            {loadError && <p className={styles.loadError} role="alert">{loadError}</p>}
            {/* FILTERS */}
            <div className={styles.filters}>
              {["All", "Admins", "RH", "Devs"].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={
                    activeFilter === filter ? styles.filterActive : undefined
                  }
                  onClick={() => handleFilterChange(filter)}
                >
                  {filter === "All" ? "Tous" : filter === "Devs" ? "Technique" : filter}
                </button>
              ))}
            </div>

            {/* TABLE */}
            <div className={styles.tableWrapper}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Nom complet</th>
                    <th scope="col">Email</th>
                    <th scope="col">Rôle</th>
                    <th scope="col">Événements</th>
                    <th scope="col">Candidatures</th>
                    <th scope="col"><span className={styles.srOnly}>Actions</span></th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    <TableRowsSkeleton columns={6} rows={8} label="Chargement des utilisateurs…" />
                  ) : paginatedUsers.length > 0 ? (
                    paginatedUsers.map((user) => (
                      <tr key={user.id} className={styles.userRow}>
                        <td>{user.name}</td>

                        <td>{user.email}</td>

                        <td className={styles.roleCell}>
                          <div className={styles.roleWrapper}>
                            <span
                              className={`${styles.role} ${getRoleBadgeClass(user)}`}
                            >
                              {user.role}
                            </span>
                          </div>
                        </td>

                        <td>{user.events}</td>

                        <td>{user.candidates}</td>

                        {/* ACTIONS */}
                        <td className={styles.actionCell}>
                          <div className={styles.actionMenuWrapper}>
                            <button
                              type="button"
                              className={styles.moreButton}
                              aria-label={`Actions pour ${user.name}`}
                              aria-haspopup="menu"
                              aria-expanded={openMenuId === user.id}
                              onClick={(event) => toggleMenu(user.id, event.currentTarget)}
                            >
                              •••
                            </button>


                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6}>Aucun utilisateur trouvé.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* MOBILE CARDS VIEW */}
            <div className={styles.mobileUsersList}>
              {loading ? (
                <ListSkeleton rows={5} label="Chargement des utilisateurs…" />
              ) : paginatedUsers.length > 0 ? (
                paginatedUsers.map((user) => (
                  <div key={user.id} className={styles.mobileUserCard}>
                    <div className={styles.mobileUserCardHeader}>
                      <div className={styles.mobileUserCardInfo}>
                        <span className={styles.mobileUserName}>
                          {user.name}
                        </span>
                        <span className={styles.mobileUserEmail}>
                          {user.email}
                        </span>
                      </div>

                      <div className={styles.mobileUserCardRight}>
                        <span
                          className={`${styles.role} ${getRoleBadgeClass(user)}`}
                        >
                          {user.role}
                        </span>

                        <div className={styles.actionMenuWrapper}>
                          <button
                            type="button"
                            className={styles.moreButton}
                            aria-label={`Actions pour ${user.name}`}
                            aria-haspopup="menu"
                              aria-expanded={openMenuId === user.id}
                              onClick={(event) => toggleMenu(user.id, event.currentTarget)}
                          >
                            •••
                          </button>


                        </div>
                      </div>
                    </div>

                    <div className={styles.mobileUserMetaRow}>
                      <span className={styles.mobileUserMetaPill}>
                        <strong>{user.events}</strong> événements
                      </span>
                      <span className={styles.mobileUserMetaPill}>
                        <strong>{user.candidates}</strong> candidatures
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className={styles.mobileNoUsers}>Aucun utilisateur trouvé.</div>
              )}
            </div>

            {openMenuId !== null && menuPosition && (() => {
              const selected = users.find((user) => user.id === openMenuId);
              return selected ? createPortal(<div ref={menuRef} className={styles.actionMenu} role="menu" aria-label={`Actions pour ${selected.name}`} style={{ position: "fixed", left: menuPosition.left, top: menuPosition.top, right: "auto", zIndex: 500 }}>
                <button type="button" role="menuitem" onClick={() => handleViewDetails(selected)}>Détails</button>
                <button type="button" role="menuitem" onClick={() => handleEditUser(selected)}>Modifier</button>
                <button type="button" role="menuitem" className={styles.deleteAction} onClick={() => handleDeleteUser(selected)}>Désactiver</button>
              </div>, document.body) : null;
            })()}
            {/* PAGINATION */}
            <footer className={styles.pagination}>
              <div className={styles.pageSize}>
                <span>{USERS_PER_PAGE}</span>
                <span>utilisateurs par page</span>
              </div>

              <div className={styles.pageNavigation}>
                <span className={styles.pageNumber}>{safeCurrentPage}</span>

                <span>sur {totalPages}</span>

                <button
                  type="button"
                  aria-label="Page précédente"
                  onClick={goToPreviousPage}
                  disabled={safeCurrentPage === 1}
                >
                  ‹
                </button>

                <button
                  type="button"
                  aria-label="Page suivante"
                  onClick={goToNextPage}
                  disabled={safeCurrentPage === totalPages}
                >
                  ›
                </button>
              </div>
            </footer>

            {/* ADD USER */}
            <AddUserModal
              isOpen={isAddUserOpen}
              onClose={() => setIsAddUserOpen(false)}
              onUserAdded={refreshUsers}
            />

            {/* EDIT USER */}
            <EditUserModal
              isOpen={isEditUserOpen}
              user={selectedUser}
              onClose={() => {
                setIsEditUserOpen(false);
                setSelectedUser(null);
              }}
              onUserUpdated={refreshUsers}
            />

            {/* USER DETAILS */}
            {isDetailsOpen && selectedUser && (
              <Modal title="User details" size="small" closeOnBackdrop
                onClose={() => {
                  setIsDetailsOpen(false);
                  setSelectedUser(null);
                }}
                footer={<>
                  <button type="button" className={modal.secondary} onClick={() => { setIsDetailsOpen(false); setSelectedUser(null); }}>Fermer</button>
                  <button
                    type="button"
                    className={modal.primary}
                    onClick={() => {
                      setIsDetailsOpen(false);
                      setIsEditUserOpen(true);
                    }}
                  >
                    Modifier l’utilisateur
                  </button>
                </>}>
              <div className={styles.detailsAvatar}>
                {selectedUser.name.charAt(0).toUpperCase()}
              </div>

              <div className={styles.detailsName}>{selectedUser.name}</div>

              <div className={styles.detailsRole}>
                <span
                  className={`${styles.role} ${getRoleBadgeClass(selectedUser)}`}
                >
                  {selectedUser.role}
                </span>
              </div>

              <div className={styles.detailsGrid}>
                <div
                  className={`${styles.detailsItem} ${styles.detailsItemFull}`}
                >
                  <span>Email</span>
                  <strong>{selectedUser.email}</strong>
                </div>

                <div className={styles.detailsItem}>
                  <span>Events selected</span>
                  <strong>{selectedUser.events}</strong>
                </div>

                <div className={styles.detailsItem}>
                  <span>Candidates selected</span>
                  <strong>{selectedUser.candidates}</strong>
                </div>
              </div>
              </Modal>
            )}

            {/* DELETE CONFIRMATION */}
            {userToDelete && (
              <ConfirmDialog title="Désactiver le compte" confirmLabel="Désactiver" busyLabel="Désactivation…"
                busy={deleting} error={deleteError} onClose={() => setUserToDelete(null)} onConfirm={confirmDeleteUser}>
                <p className={modal.text}>Désactiver le compte de <strong>{userToDelete.name || userToDelete.email}</strong> ?</p>
                <p className={modal.hint}>Son historique sera conservé.</p>
              </ConfirmDialog>
            )}
          </div>
        );
      }}
    </DashboardLayout>
  );
}
