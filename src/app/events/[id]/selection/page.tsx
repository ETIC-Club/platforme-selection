"use client";
import { use } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SelectionSheet } from "@/components/SelectionSheet";
import { useEventName } from "@/components/EventNameProvider";

// Coordinators' final selection: every candidate ranked by evaluation, accepted group by group.
export default function SelectionPage({ params }: { params: Promise<{ id: string }> }) {
  const eventId = use(params).id;
  const eventName = useEventName();
  return <DashboardLayout hideSearch eventContext={{ id: eventId, name: eventName }}>{({ role }) => role === "SUPER_ADMIN"
    ? <SelectionSheet key={eventId} eventId={eventId} />
    : <p role="alert">La sélection finale est réservée aux coordinateurs.</p>}</DashboardLayout>;
}
