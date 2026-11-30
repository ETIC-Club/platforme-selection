"use client";

import { Modal, modalStyles as modal } from "@/components/Modal";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DownloadIcon } from "./Icons";
import styles from "./CloseEventModal.module.css";

interface CloseEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventId: number;
  eventName: string;
}

export function CloseEventModal({
  isOpen,
  onClose,
  eventId,
  eventName,
}: CloseEventModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [exportStats, setExportStats] = useState<{
    acceptedCount: number;
    totalExported: number;
    fileName: string;
  } | null>(null);

  if (!isOpen) return null;

  const handleCloseEvent = async () => {
    setLoading(true);
    setError(null);

    try {
      // No body, so no JSON Content-Type: the API would try to parse it and fail.
      const response = await fetch(`/api/events/${eventId}/close`, {
        method: "POST",
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.error || "Échec de la clôture de l'événement.",
        );
      }

      const data = await response.json();

      // Trigger automatic browser download of the CSV
      if (data.csvContent) {
        const blob = new Blob([data.csvContent], {
          type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute(
          "download",
          data.fileName || `candidats_acceptes_event_${eventId}.csv`,
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }

      setExportStats({
        acceptedCount: data.acceptedCount ?? 0,
        totalExported: data.totalExported ?? 0,
        fileName: data.fileName,
      });
      setIsSuccess(true);
    } catch (err: unknown) {
      console.error("Error closing event:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue lors de la clôture de l'événement.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = () => {
    setIsSuccess(false);
    setError(null);
    onClose();
    if (typeof window !== "undefined") {
      router.push("/history");
      router.refresh();
    }
  };

  if (!isSuccess)
    return (
      <Modal title="Clôturer l’événement" size="small" onClose={onClose} busy={loading} closeOnBackdrop error={error}
        footer={<>
          <button type="button" className={modal.secondary} onClick={onClose} disabled={loading}>Annuler</button>
          <button type="button" className={modal.primary} onClick={handleCloseEvent} disabled={loading}>
            {loading ? <><span className={modal.spinner} />Exportation en cours...</> : <><DownloadIcon width={16} height={16} />Clôturer & Exporter le CSV</>}
          </button>
        </>}>
        <p className={modal.text}>Êtes-vous sûr de vouloir clôturer définitivement <strong>{eventName}</strong> ?</p>
        <div className={styles.infoBox}>
          <div className={styles.infoTitle}>
            <DownloadIcon width={16} height={16} />
            <span>Export automatique des résultats</span>
          </div>
          <p className={styles.infoText}>
            La clôture génère et télécharge instantanément un fichier <strong>.CSV</strong> contenant la liste de tous les{" "}
            <strong>candidats acceptés</strong> avec leurs coordonnées (Nom, Prénom, Email et Téléphone). L’export vers un
            nouvel onglet Google Sheets est disponible dans le tableau de bord après clôture.
          </p>
        </div>
      </Modal>
    );

  return (
    <Modal title="Événement clôturé avec succès !" size="small" onClose={onClose} closeOnBackdrop
      footer={<>
        <button type="button" className={modal.secondary} onClick={() => { onClose(); router.push("/"); router.refresh(); }}>
          Retour aux Événements
        </button>
        <button type="button" className={modal.primary} onClick={handleFinish}>Voir dans l’Historique →</button>
      </>}>
      <p className={modal.text}>
        L’événement a été clôturé et transféré dans la colonne de l’<strong>Historique</strong>. Le fichier CSV contenant
        exclusivement les candidats acceptés a été téléchargé.
      </p>
      {exportStats && (
        <div className={styles.statsCard}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Candidats admis exportés</span>
            <span className={styles.statValue}>{exportStats.acceptedCount}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Nouveau statut</span>
            <span className={styles.statValue} style={{ color: "#d97706" }}>Clôturé (Historique)</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Fichier généré</span>
            <span className={styles.statFileName}>{exportStats.fileName}</span>
          </div>
        </div>
      )}
      <Link className={styles.sheetLink} href={`/events/${eventId}`} onClick={onClose}>
        Exporter vers Google Sheets depuis le tableau de bord
      </Link>
    </Modal>
  );
}
