"use client";
import { use } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SelectorCandidatesView } from "@/components/SelectorCandidatesView";
export default function EvaluationsPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  return <DashboardLayout hideSearch selectionMode eventContext={{ id, name: `Événement #${id}` }}>{() => <SelectorCandidatesView eventId={id} eventName={`Événement #${id}`} mode="history" />}</DashboardLayout>;
}
