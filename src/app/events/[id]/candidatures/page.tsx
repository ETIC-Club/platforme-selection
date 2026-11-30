"use client";

import React, { use } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ArrowLeftIcon } from "@/components/Icons";
import { useEventName } from "@/components/EventNameProvider";
import { useAuth } from "@/context/AuthContext";
import styles from "@/components/dashboard.module.css";
import { CandidateList } from "@/components/candidates/CandidateList";
import { SelectorCandidatesView } from "@/components/SelectorCandidatesView";

interface CandidaturesPageProps {
  params: Promise<{ id: string }>;
}

export default function CandidaturesPage({ params }: CandidaturesPageProps) {
  const resolvedParams = use(params);
  const eventId = Number(resolvedParams.id);
  const { user } = useAuth();
  const isAdmin = user?.role === "SUPER_ADMIN";

  const eventName = useEventName();

  return (
    <DashboardLayout hideSearch={!isAdmin} selectionMode={!isAdmin} eventContext={{ id: eventId, name: eventName }}>
      {({ searchQuery, role }) => {
        // ADMIN VIEW - Strict preservation of the admin candidate table
        if (role === "SUPER_ADMIN" || isAdmin) {
          return (
            <div className={styles.mainCard}>
              <div className={styles.mainHeader}>
                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <Link
                      href={`/events/${eventId}`}
                      className={styles.backLink}
                      style={{ fontSize: "14px" }}
                    >
                      <ArrowLeftIcon />
                      <span>Retour à l&apos;événement</span>
                    </Link>
                  </div>
                  <h1 className={styles.pageTitle} style={{ marginTop: "6px" }}>
                    Candidatures ({eventName})
                  </h1>
                  <p
                    style={{
                      fontSize: "13px",
                      color: "#6B7280",
                      marginTop: "2px",
                    }}
                  >
                    Consultez les candidatures et gérez les décisions finales.
                  </p>
                </div>
              </div>

              <div style={{ marginTop: "20px" }}>
                <CandidateList
                  eventId={eventId}
                  status="all"
                  initialItems={[]}
                  initialNextCursor={null}
                  initialTotal={0}
                  showStatusSwitch
                  showDecisionControl={true}
                  searchQuery={searchQuery}
                  autoFetch={true}
                />
              </div>
            </div>
          );
        }

        // SELECTOR VIEW - Pixel-perfect Story / Carousel candidate evaluation experience
        return (
          <SelectorCandidatesView
            eventId={eventId}
            eventName={eventName}
          />
        );
      }}
    </DashboardLayout>
  );
}
