"use client";

import { createContext, useContext, type ReactNode } from "react";

const EventName = createContext("");

/** Filled by the server layout of /events/[id], so the name is there on the first paint. */
export function EventNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <EventName.Provider value={name}>{children}</EventName.Provider>;
}

export const useEventName = () => useContext(EventName);
