"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  SearchIcon,
  ArrowLeftIcon,
} from "./Icons";
import { ASSETS } from "@/lib/theme";
import styles from "./dashboard.module.css";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";

export type RolePreview =
  "SUPER_ADMIN" | "SELECTOR_RH" | "SELECTOR_TECHNIQUE" | "STANDARD_USER";

interface TopBarProps {
  hideSearch?: boolean;
  currentRole: RolePreview;
  onRoleChange?: (role: RolePreview) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  userName?: string;
  userEmail?: string;
  eventContext?: { id: number; name: string } | null;
}

export function TopBar({
  currentRole,
  hideSearch = false,
  searchQuery,
  onSearchChange,
  userName = "ETIC BENETIC",
  userEmail = "etic@esi.dz",
  eventContext,
}: TopBarProps) {
  const { canSwitchRole, refreshUser } = useAuth();
  const router = useRouter();
  const [switching, setSwitching] = React.useState(false);
  const [roleError, setRoleError] = React.useState("");
  const switchRole = async (role: string) => {
    setSwitching(true);
    setRoleError("");
    try {
      const response = await fetch("/api/auth/dev-role", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Changement de rôle impossible.");
      }
      await refreshUser();
      router.push("/");
      router.refresh();
    } catch (error) {
      setRoleError(error instanceof Error ? error.message : "Changement de rôle impossible.");
    } finally {
      setSwitching(false);
    }
  };
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  return (
    <header className={styles.topbar}>
      {/* Desktop TopBar */}
      <div className={styles.desktopTopBar}>
        {!hideSearch && <div className={styles.searchContainer}>
          <SearchIcon className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Rechercher…"
            aria-label="Rechercher dans la page"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={styles.searchInput}
          />
        </div>}

        <div className={styles.topbarActions}>
          <div className={styles.roleSelector}>
            <label
              htmlFor="role-select"
              style={{ fontSize: "11px", color: "#6B7280" }}
            >
              Rôle:
            </label>
            <select
              id="role-select"
              value={currentRole}
              disabled={!canSwitchRole || switching}
              onChange={(e) => void switchRole(e.target.value)}
              className={styles.roleSelectDropdown}
            >
              <option value="SUPER_ADMIN">Admin</option>
              <option value="SELECTOR_TECHNIQUE">Sélecteur Dev</option>
              <option value="SELECTOR_RH">Sélecteur RH</option>
            </select>
            {roleError && <span role="alert">{roleError}</span>}
          </div>

          <div
            className={styles.profileSection}
            aria-label={`Compte connecté : ${userName}`}
          >
            <div className={styles.avatar}>{getInitials(userName)}</div>
            <div className={styles.profileMeta}>
              <span className={styles.profileName}>{userName}</span>
              <span className={styles.profileRoleBadge}>{userEmail}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile TopBar (Image 2) */}
      <div className={styles.mobileTopBar}>
        <div className={styles.mobileHeaderRow}>
          <div className={styles.mobileBrand}>
            <Image
              src={ASSETS.logo}
              alt="ETIC Logo"
              width={34}
              height={30}
              style={{ objectFit: "contain" }}
            />
            <div className={styles.mobileBrandText}>
              <span className={styles.mobileBrandTitle}>PLATFORM</span>
              <span className={styles.mobileBrandSub}>SELECTION</span>
            </div>
          </div>

          <div className={styles.mobileActions}>
            <div className={styles.mobileAvatar}>{getInitials(userName)}</div>
          </div>
        </div>

        {eventContext && (
          <div className={styles.mobileEventRow}>
            <Link href="/" className={styles.mobileBackBtn}>
              <ArrowLeftIcon width={16} height={16} />
              <span>Retour aux événements</span>
            </Link>
          </div>
        )}

        {!hideSearch && <div className={styles.mobileSearchContainer}>
          <SearchIcon className={styles.searchIcon} width={16} height={16} />
          <input
            type="text"
            placeholder="Rechercher…"
            aria-label="Rechercher dans la page"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={styles.mobileSearchInput}
          />
        </div>}
      </div>
    </header>
  );
}
