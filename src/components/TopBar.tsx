"use client";

import Image from "next/image";
import Link from "next/link";
import {
  SearchIcon,
  ArrowLeftIcon,
} from "./Icons";
import { ASSETS } from "@/lib/theme";
import styles from "./dashboard.module.css";

export type RolePreview =
  "SUPER_ADMIN" | "SELECTOR_RH" | "SELECTOR_TECHNIQUE" | "STANDARD_USER";

interface TopBarProps {
  hideSearch?: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  userName?: string;
  userEmail?: string;
  eventContext?: { id: string; name: string } | null;
}

export function TopBar({
  hideSearch = false,
  searchQuery,
  onSearchChange,
  userName = "ETIC BENETIC",
  userEmail = "etic@esi.dz",
  eventContext,
}: TopBarProps) {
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
