"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarIcon,
  UsersIcon,
  HistoryIcon,
  LogsIcon,
  LogoutIcon,
  ArrowLeftIcon,
  FolderIcon,
  UserSingleIcon,
  LockIcon,
} from "./Icons";
import { CloseEventModal } from "./CloseEventModal";
import styles from "./dashboard.module.css";
import { ASSETS } from "@/lib/theme";
import { useAuth } from "@/context/AuthContext";

export interface EventContext {
  id: string;
  name: string;
}

interface SidebarProps {
  isSuperAdmin: boolean;
  eventContext?: EventContext | null;
}

export function Sidebar({ isSuperAdmin, eventContext }: SidebarProps) {
  const pathname = usePathname();
  const [isCandidatureOpen, setIsCandidatureOpen] = useState(true);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);

  // Navigation items when outside an event
  const globalNavItems = [
    {
      name: "ÉVÉNEMENTS",
      href: "/",
      icon: CalendarIcon,
      active: pathname === "/",
      rolesAllowed: "all" as const,
    },
    {
      name: "UTILISATEURS",
      href: "/users",
      icon: UsersIcon,
      active:
        pathname.startsWith("/users") || pathname.startsWith("/selectors"),
      rolesAllowed: "admin_only" as const,
    },
    {
      name: "HISTORIQUE",
      href: "/history",
      icon: HistoryIcon,
      active: pathname === "/history",
      rolesAllowed: "admin_only" as const,
    },
    {
      name: "JOURNAL",
      href: "/logs",
      icon: LogsIcon,
      active: pathname === "/logs",
      rolesAllowed: "super_admin_only" as const,
    },
  ];

  // Navigation items when inside an event (matching Figma node 183:413)
  const eventId = eventContext?.id ?? 1;
  const eventNavItems = [
    {
      name: "Tableau de bord",
      href: `/events/${eventId}`,
      icon: FolderIcon,
      active: pathname === `/events/${eventId}`,
      rolesAllowed: "all" as const,
    },
    {
      name: "Sélecteurs",
      href: `/events/${eventId}/selectors`,
      icon: UsersIcon,
      active: pathname === `/events/${eventId}/selectors`,
      rolesAllowed: "admin_only" as const,
    },
    {
      name: isSuperAdmin ? "Candidatures" : "Mes candidatures",
      href: `/events/${eventId}/candidatures`,
      icon: UserSingleIcon,
      active: pathname.includes(`/events/${eventId}/candidatures`) || pathname === `/events/${eventId}/selection`,
      rolesAllowed: "all" as const,
      subItems: isSuperAdmin
        ? [
            {
              name: "À traiter",
              href: `/events/${eventId}/candidatures/to-review`,
            },
            {
              name: "Décisions finales",
              href: `/events/${eventId}/candidatures/decisions`,
            },
            {
              name: "Sélection finale",
              href: `/events/${eventId}/selection`,
            },
          ]
        : [],
    },
  ];

  if (!isSuperAdmin) {
    globalNavItems.push({ name: "Mes évaluations", href: "/my-evaluations", icon: HistoryIcon, active: pathname === "/my-evaluations", rolesAllowed: "all" });
    eventNavItems.push({ name: "Mes évaluations", href: `/events/${eventId}/evaluations`, icon: HistoryIcon, active: pathname.endsWith("/evaluations"), rolesAllowed: "all" });
  }

  const currentNavItems = eventContext ? eventNavItems : globalNavItems;

  const { logout } = useAuth();

  return (
    <aside className={styles.sidebar}>
      <div>
        <div className={styles.logoArea}>
          <Image
            src={ASSETS.logo}
            alt="Club ETIC Logo"
            width={44}
            height={38}
            style={{ objectFit: "contain" }}
            priority
          />
          <span className={styles.brandTitle}>PLATFORM SELECTION</span>
        </div>

        {eventContext && (
          <div className={styles.eventContextSection}>
            <Link href="/" className={styles.backLink}>
              <ArrowLeftIcon />
              <span>Tous les événements</span>
            </Link>
            <h2 className={styles.eventContextTitle}>{eventContext.name}</h2>
          </div>
        )}

        <nav className={styles.navSection}>
          <div className={styles.sectionHeader}>MENU</div>
          <ul className={styles.navList}>
            {currentNavItems.map((item) => {
              if (item.rolesAllowed === "super_admin_only" && !isSuperAdmin) {
                return null;
              }
              if (item.rolesAllowed === "admin_only" && !isSuperAdmin) {
                // Non-admins see Candidatures & Dashboard, but Selectors is restricted
                return null;
              }

              const Icon = item.icon;
              const itemWithSub = item as typeof item & {
                subItems?: Array<{ name: string; href: string }>;
              };
              const hasSubItems =
                itemWithSub.subItems && itemWithSub.subItems.length > 0;

              if (hasSubItems) {
                return (
                  <li key={item.name}>
                    <button type="button" aria-expanded={isCandidatureOpen}
                      className={`${styles.navItem} ${item.active ? styles.navItemActive : ""}`}
                      onClick={() => setIsCandidatureOpen(!isCandidatureOpen)}
                      style={{ cursor: "pointer" }}
                    >
                      {item.active && (
                        <span className={styles.activeIndicator} />
                      )}
                      <Icon className={item.active ? styles.activeIcon : ""} />
                      <span>{item.name}</span>
                      <span
                        style={{
                          marginLeft: "auto",
                          transform: isCandidatureOpen
                            ? "rotate(180deg)"
                            : "none",
                          transition: "transform 0.2s",
                          fontSize: "10px",
                          color: item.active
                            ? "var(--color-primary-teal)"
                            : "inherit",
                        }}
                      >
                        ▼
                      </span>
                    </button>
                    {isCandidatureOpen && (
                      <div className={styles.subMenuContainer}>
                        {itemWithSub.subItems?.map((sub) => {
                          const isSubActive = pathname === sub.href;
                          return (
                            <Link
                              key={sub.name}
                              href={sub.href}
                              className={`${styles.subMenuItem} ${isSubActive ? styles.subMenuItemActive : ""}`}
                            >
                              <div
                                className={`${styles.subMenuDot} ${isSubActive ? styles.subMenuDotActive : ""}`}
                              />
                              <span>{sub.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              }

              return (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    className={`${styles.navItem} ${item.active ? styles.navItemActive : ""}`}
                  >
                    {item.active && <span className={styles.activeIndicator} />}
                    <Icon className={item.active ? styles.activeIcon : ""} />
                    <span>{item.name}</span>
                    {item.rolesAllowed !== "all" && (
                      <span className={styles.badgeRole}>Admin</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div>
        <div className={styles.extraHeader}>EXTRA</div>
        <ul className={styles.navList}>
          <li>
            <button
              type="button"
              onClick={logout}
              className={styles.navItem}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                textAlign: "left",
                fontFamily: "inherit",
                fontSize: "inherit",
                color: "#C1333F",
                fontWeight: 700,
              }}
            >
              <LogoutIcon style={{ color: "#C1333F" }} />
              <span style={{ color: "#C1333F", fontWeight: 700 }}>DÉCONNEXION</span>
            </button>
          </li>

          {eventContext && isSuperAdmin && (
            <li style={{ marginTop: "6px" }}>
              <button
                type="button"
                onClick={() => setIsCloseModalOpen(true)}
                className={styles.navItem}
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  textAlign: "left",
                  fontFamily: "inherit",
                  fontSize: "inherit",
                  color: "#D97706",
                  fontWeight: 700,
                }}
              >
                <LockIcon style={{ color: "#D97706" }} />
                <span style={{ color: "#D97706", fontWeight: 700 }}>
                  CLÔTURER
                </span>
              </button>
            </li>
          )}
        </ul>
      </div>

      {eventContext && (
        <CloseEventModal
          isOpen={isCloseModalOpen}
          onClose={() => setIsCloseModalOpen(false)}
          eventId={eventContext.id}
          eventName={eventContext.name}
        />
      )}
    </aside>
  );
}
