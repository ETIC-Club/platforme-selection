"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/DashboardLayout";
import styles from "@/components/eventManagement.module.css";
import { CardsSkeleton } from "@/components/Skeleton";
export default function MyEvaluations() {
  const [events, setEvents] = useState<Array<{ id: string; name: string; status: string }>>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/events?all=true", { signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error("Chargement impossible."); const data = await response.json(); if (!controller.signal.aborted) setEvents(data.events); }).catch((err) => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, []);
  return <DashboardLayout>{({ searchQuery }) => <section className={styles.container}><h1>Mes évaluations et archives</h1>{error && <p role="alert">{error}</p>}{!loaded && <CardsSkeleton count={3} label="Chargement des événements…" />}{loaded && !error && !events.length && <p>Aucun événement ne vous est encore attribué.</p>}{events.filter((event) => event.name.toLowerCase().includes(searchQuery.toLowerCase())).map((event) => <div className={styles.panel} key={event.id}><h2>{event.name}</h2><p>{event.status === "termine" ? "Clôturé · Lecture seule" : "En cours"}</p><Link href={`/events/${event.id}/evaluations`}>Consulter mes évaluations</Link></div>)}</section>}</DashboardLayout>;
}
