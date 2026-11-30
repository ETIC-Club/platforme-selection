import { AppShellSkeleton } from "@/components/Skeleton";

// Shown instantly while the server layout of an event is being prepared.
export default function Loading() {
  return <AppShellSkeleton label="Chargement de l’événement…" />;
}
