"use client";
import { use } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SelectorCandidatesView } from "@/components/SelectorCandidatesView";
import { useEventName } from "@/components/EventNameProvider";
export default function EvaluationsPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const name = useEventName();
  return <DashboardLayout hideSearch selectionMode eventContext={{ id, name }}>{() => <SelectorCandidatesView eventId={id} eventName={name} mode="history" />}</DashboardLayout>;
}
