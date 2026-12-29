"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import Cockpit from "../components/cockpit";
import { createDemoStore, sampleDocument } from "@/lib/demo/store";
import { demoScenario } from "@/lib/demo/fixtures";

/**
 * Installs a fail-closed request layer before the cockpit mounts: every API
 * call is answered by the in-memory demo store. Only same-origin Next.js
 * assets and page data pass through. Links into the private backend are blocked.
 */
export default function DemoShell() {
  // The cockpit may only mount once the request layer is installed.
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const store = createDemoStore(demoScenario(new URLSearchParams(location.search).get("szenario")));
    const realFetch = window.fetch.bind(window);
    const RealXHR = window.XMLHttpRequest;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, location.href);
      if (url.origin !== location.origin) return Response.json({ error: "Externe Anfragen sind in der Demo gesperrt." }, { status: 403 });
      if (url.pathname.startsWith("/_next/") || url.pathname.startsWith("/__nextjs") || url.pathname === "/demo") return realFetch(input, init);
      return store.request(url.pathname + url.search, init);
    };
    window.XMLHttpRequest = store.DemoUpload as unknown as typeof XMLHttpRequest;
    const handleLinks = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || event.defaultPrevented) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.pathname === "/demo" || /\.(md|mjs|pdf|png|svg)$/.test(url.pathname)) return;
      event.preventDefault();
      if (!url.pathname.startsWith("/api/materials")) return setNotice("Dieser Bereich braucht eine private Instanz.");
      const sample = sampleDocument(decodeURIComponent(url.pathname.split("/")[3] ?? ""));
      if (sample) window.open(sample, "_blank", "noopener,noreferrer");
      else setNotice("Für diese Unterlage gibt es in der Demo keine Datei.");
    };
    // Capture phase: before next/link would start a navigation of its own.
    document.addEventListener("click", handleLinks, true);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
    return () => {
      window.fetch = realFetch;
      window.XMLHttpRequest = RealXHR;
      document.removeEventListener("click", handleLinks, true);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  return <>
    <aside className="demo-banner" aria-label="Demomodus">
      <b>Demo</b><span>Fiktive Daten, Änderungen verschwinden beim Neuladen.</span>
      <em role="status">{notice}</em>
      <button aria-label="Demo zurücksetzen" onClick={() => window.location.reload()}><RefreshCw size={14} aria-hidden /><span>Zurücksetzen</span></button>
    </aside>
    {ready && <Cockpit timetableEnabled />}
  </>;
}
