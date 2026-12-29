"use client";
import { useMemo, useSyncExternalStore } from "react";
import { SESSION_KEY, parseSession, type StudySession } from "@/lib/study-session";

/** The one learning session of this device. Storage may be blocked or full; then the page simply runs without one. */
const listeners = new Set<() => void>();
/** Newer than the storage, which refused the last change of the running session. Lasts until the page is reloaded. */
let held: string | null = null;
const read = () => {
  if (held) return held;
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
};
export const readSession = () => parseSession(read());
export function saveSession(session: StudySession | null) {
  const text = session && JSON.stringify(session);
  try {
    if (text) localStorage.setItem(SESSION_KEY, text);
    else localStorage.removeItem(SESSION_KEY);
    held = null;
    return true;
  } catch {
    // A session that already runs goes on without the storage; a new one is refused, the page then says so.
    const goesOn = !!session && readSession()?.sessionId === session.sessionId;
    held = goesOn ? text : null;
    return goesOn;
  } finally {
    listeners.forEach((run) => run());
  }
}
const subscribe = (run: () => void) => {
  if (read() && !readSession()) saveSession(null); // unreadable content is dropped once
  const other = (e: StorageEvent) => { if (e.key === SESSION_KEY || e.key === null) { held = null; run(); } };
  listeners.add(run);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(run);
    window.removeEventListener("storage", other);
  };
};
export function useStoredSession() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => parseSession(raw), [raw]);
}
