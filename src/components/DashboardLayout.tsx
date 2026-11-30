"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Sidebar, EventContext } from "./Sidebar";
import { TopBar, RolePreview } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { AppShellSkeleton } from "./Skeleton";
import { useAuth } from "@/context/AuthContext";
import styles from "./dashboard.module.css";

interface DashboardLayoutProps {
  selectionMode?: boolean;
  hideSearch?: boolean;
  eventContext?: EventContext | null;
  children: (props: { searchQuery: string; role: RolePreview }) => React.ReactNode;
}

export function DashboardLayout({ eventContext, children, selectionMode = false, hideSearch = false }: DashboardLayoutProps) {
  const { user, isLoading } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/login");
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return <AppShellSkeleton />;
  }

  const activeRole: RolePreview = user.role;
  const isSuperAdmin = activeRole === "SUPER_ADMIN";

  return (
    <div className={`${styles.dashboardWrapper} ${selectionMode ? styles.mobileFocus : ""}`}>
      <div className={styles.appChrome}><Sidebar isSuperAdmin={isSuperAdmin} eventContext={eventContext} /></div>

      <div className={styles.contentWrapper}>
        <div className={styles.appChrome}><TopBar
          hideSearch={hideSearch}
          currentRole={activeRole}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          userName={user.name}
          userEmail={user.email}
          eventContext={eventContext}
        /></div>

        <main className={styles.mainContainer}>
          {children({ searchQuery, role: activeRole })}
        </main>
      </div>

      <div className={styles.appChrome}><BottomNav eventId={eventContext?.id} /></div>
    </div>
  );
}
