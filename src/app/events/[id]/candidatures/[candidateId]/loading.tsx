"use client";

import { useParams } from "next/navigation";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useEventName } from "@/components/EventNameProvider";
import { ProfileSkeleton } from "@/components/Skeleton";

// The candidate is read on the server: keep the real navigation and show its silhouette.
export default function Loading() {
  const id = Number(useParams<{ id: string }>().id);
  const name = useEventName();
  return <DashboardLayout hideSearch eventContext={{ id, name }}>{() => <ProfileSkeleton />}</DashboardLayout>;
}
