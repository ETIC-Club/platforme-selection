"use client";
import { use, useEffect, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SelectorDashboardView } from "@/components/SelectorDashboardView";
import { AdminEventDashboard } from "@/components/AdminEventDashboard";
import { useAuth } from "@/context/AuthContext";
import type { CandidateDetail } from "@/services/candidateService";

export default function InsideEventPage({ params }: { params: Promise<{ id: string }> }) {
  const eventId = Number(use(params).id);
  const { user } = useAuth();
  const isAdmin = user?.role === "SUPER_ADMIN";
  const [eventName, setEventName] = useState(`Événement #${eventId}`);
  const [candidates, setCandidates] = useState<CandidateDetail[]>([]);
  const [error, setError] = useState("");
  const [loadedEventId, setLoadedEventId] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/events/${eventId}/candidates`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Événement inaccessible.");
      if (controller.signal.aborted) return;
      setError(""); setEventName(data.eventName); setCandidates(data.candidates); setLoadedEventId(eventId);
    }
    void load().catch((err) => { if (!controller.signal.aborted) { setError(err.message); setLoadedEventId(eventId); } });
    return () => controller.abort();
  }, [eventId]);
  return <DashboardLayout hideSearch eventContext={{ id: eventId, name: eventName }}>{() => loadedEventId !== eventId ? <p role="status">Chargement de l’événement…</p> : error ? <p role="alert">{error}</p> : isAdmin
    ? <AdminEventDashboard eventId={eventId} />
    : <SelectorDashboardView eventId={eventId} eventName={eventName} candidates={candidates} />}</DashboardLayout>;
}
