"use client";
import { useEffect, useState } from "react";
import type { Material } from "@/lib/material-model";
import { requestJson } from "@/lib/request";
import { Field } from "./dialog";

export type TaskSource = { sourceMaterialId?: string | null; sourcePageStart?: number | null; sourcePageEnd?: number | null; sourceExercise?: string };
export const emptySource = { sourceMaterialId: null, sourcePageStart: null, sourcePageEnd: null, sourceExercise: "" };
/** The original document a block works with, optionally down to page and exercise. */
export function TaskSourceFields({ moduleId, value, onChange }: { moduleId?: string; value: TaskSource; onChange: (patch: TaskSource) => void }) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    if (moduleId) requestJson<{ data: Material[] }>(`/api/materials?moduleId=${encodeURIComponent(moduleId)}`, { signal: controller.signal })
      .then((result) => { setMaterials(result.data); setError(""); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [moduleId]);
  const available = materials.filter((m) => m.moduleId === moduleId), page = (raw: string) => (raw ? Number(raw) : null);
  return (
    <>
      <Field label="Unterlage" hint={error ? `Die Unterlagen konnten nicht geladen werden. ${error}` : !moduleId ? "Wähle zuerst ein Thema." : undefined}>
        <select value={value.sourceMaterialId || ""} disabled={!moduleId} onChange={(e) => onChange({ ...emptySource, sourceMaterialId: e.target.value || null })}>
          <option value="">Keine</option>
          {value.sourceMaterialId && !available.some((m) => m.id === value.sourceMaterialId) && <option value={value.sourceMaterialId}>Aktuell verknüpfte Unterlage</option>}
          {available.map((m) => <option key={m.id} value={m.id}>{m.title}, {m.documentType}</option>)}
        </select>
      </Field>
      {value.sourceMaterialId && (
        <>
          <Field label="Seite" size="third"><input type="number" inputMode="numeric" min={1} max={100000} value={value.sourcePageStart ?? ""} onChange={(e) => onChange({ sourcePageStart: page(e.target.value), ...(!e.target.value ? { sourcePageEnd: null } : {}) })} /></Field>
          <Field label="Bis Seite" size="third"><input type="number" inputMode="numeric" min={value.sourcePageStart || 1} max={100000} disabled={!value.sourcePageStart} value={value.sourcePageEnd ?? ""} onChange={(e) => onChange({ sourcePageEnd: page(e.target.value) })} /></Field>
          <Field label="Aufgabe im Blatt" size="date"><input maxLength={120} value={value.sourceExercise || ""} placeholder="z. B. 3 b)" onChange={(e) => onChange({ sourceExercise: e.target.value })} /></Field>
          <p className="form-hint">Seiten zählen ab dem Deckblatt der PDF.</p>
        </>
      )}
    </>
  );
}
