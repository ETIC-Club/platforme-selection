"use client";
import { use, useEffect, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SelectorDashboardView } from "@/components/SelectorDashboardView";
import { AdminEventDashboard } from "@/components/AdminEventDashboard";
import { useEventName } from "@/components/EventNameProvider";
import { DashboardSkeleton } from "@/components/Skeleton";
import type { CandidateDetail } from "@/services/candidateService";

// Only selectors need their candidate list here; the admin dashboard loads its own data.
function SelectorHome({ eventId, eventName }: { eventId: number; eventName: string }) {
  const [candidates, setCandidates] = useState<CandidateDetail[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/events/${eventId}/candidates`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Événement inaccessible.");
      if (!controller.signal.aborted) setCandidates(data.candidates);
    }
    void load().catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [eventId]);
  if (error) return <p role="alert">{error}</p>;
  if (!candidates) return <DashboardSkeleton tiles={4} />;
  return <SelectorDashboardView eventId={eventId} eventName={eventName} candidates={candidates} />;
}

export default function InsideEventPage({ params }: { params: Promise<{ id: string }> }) {
  const eventId = Number(use(params).id);
  const eventName = useEventName();
  return <DashboardLayout hideSearch eventContext={{ id: eventId, name: eventName }}>{({ role }) => role === "SUPER_ADMIN"
    ? <AdminEventDashboard key={eventId} eventId={eventId} />
    : <SelectorHome key={eventId} eventId={eventId} eventName={eventName} />}</DashboardLayout>;
}
