"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, CircleAlert, FileText, UploadCloud, X } from "lucide-react";
import { materialTypes, type Material, type MaterialType } from "@/lib/material-model";
import { materialRequest as request, runMaterialUpload, validatePdf, type UploadStage } from "@/lib/material-upload-client";
import type { Task } from "@/lib/model";
import { dayName } from "@/lib/day-plan";
import { SIGNED_OUT } from "@/lib/request";
import { CancelButton, Field, Modal, More } from "./dialog";
import { Problem } from "./problem";

export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}\u00a0KB` : `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })}\u00a0MB`;
export const errorText = (err: unknown) => err instanceof Error ? err.message : "Bitte erneut versuchen.";
type Metadata = Pick<Material, "title" | "documentType" | "semester" | "description" | "relatedMaterialId">;
const initial: Metadata = { title: "", documentType: "Vorlesung/Skript", semester: "", description: "", relatedMaterialId: null };

function TypeField({ value, onChange, label = "Art" }: { value: MaterialType; onChange: (v: MaterialType) => void; label?: string }) {
  return (
    <Field label={label} size="half">
      <select value={value} onChange={(e) => onChange(e.target.value as MaterialType)}>{materialTypes.map((t) => <option key={t}>{t}</option>)}</select>
    </Field>
  );
}
function SemesterField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field label="Semester" size="half"><input maxLength={80} placeholder="z. B. WS 2026/27" value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
function MoreFields({ value, setValue, materials }: { value: Metadata; setValue: (v: Metadata) => void; materials: Material[] }) {
  return (
    <>
      <Field label="Beschreibung"><textarea maxLength={1000} rows={2} value={value.description} onChange={(e) => setValue({ ...value, description: e.target.value })} /></Field>
      <Field label="Gehört zu">
        <select value={value.relatedMaterialId || ""} onChange={(e) => setValue({ ...value, relatedMaterialId: e.target.value || null })}>
          <option value="">Keine andere Unterlage</option>
          {materials.filter((m) => m.state === "ready").map((m) => <option key={m.id} value={m.id}>{m.title}, {m.documentType}</option>)}
        </select>
      </Field>
    </>
  );
}

type QueuedFile = { key: string; file: File; title: string; materialId?: string; stage?: UploadStage; percent: number; error?: string; invalid?: string };
const baseName = (f: File) => f.name.replace(/\.pdf$/i, "").slice(0, 300);
const stageText = (f: QueuedFile) =>
  f.invalid || f.error ||
  (f.stage === "preparing" ? "Wird vorbereitet"
    : f.stage === "uploading" ? `${f.percent} % übertragen`
      : f.stage === "verifying" ? "Wird geprüft und gespeichert"
        : f.stage === "done" ? "Gespeichert" : "");

export function UploadDialog({ moduleId, materials, resume, onClose, onChange }: { moduleId: string; materials: Material[]; resume?: Material; onClose: () => void; onChange: () => void }) {
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [value, setValue] = useState<Metadata>(resume || initial);
  const [busy, setBusy] = useState(false), [checking, setChecking] = useState(false), [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const processing = useRef(false), selecting = useRef(false);
  const busyRef = useRef(false);
  useEffect(() => {
    const preventLeave = (event: BeforeUnloadEvent) => { if (busyRef.current) event.preventDefault(); };
    window.addEventListener("beforeunload", preventLeave);
    return () => window.removeEventListener("beforeunload", preventLeave);
  }, []);
  const patch = (key: string, update: Partial<QueuedFile>) => setFiles((previous) => previous.map((item) => item.key === key ? { ...item, ...update } : item));
  async function addFiles(selected: File[]) {
    if (processing.current || selecting.current || !selected.length) return;
    selecting.current = true; setChecking(true); setError("");
    try {
      if (resume && (selected.length !== 1 || selected[0].name.trim() !== resume.fileName || selected[0].size !== resume.size)) {
        setError(`Bitte wähle „${resume.fileName}“ (${fileSize(resume.size)}) erneut aus.`); return;
      }
      const additions = await Promise.all(selected.map(async (file) => ({
        key: `${file.name}:${file.size}:${file.lastModified}`, file,
        title: resume?.title || baseName(file),
        materialId: resume?.id, percent: 0, invalid: await validatePdf(file) || undefined,
      })));
      setFiles((previous) => {
        if (resume) return additions;
        const unique = new Map(previous.map((item) => [item.key, item]));
        additions.forEach((item) => { if (!unique.has(item.key)) unique.set(item.key, item); });
        return [...unique.values()];
      });
    } catch { setError("Die Datei konnte nicht gelesen werden. Bitte erneut auswählen."); }
    finally { selecting.current = false; setChecking(false); }
  }
  const remaining = files.filter((f) => f.stage !== "done" && !f.invalid);
  const saved = files.filter((f) => f.stage === "done").length;
  const allSaved = files.length > 0 && saved === files.length;
  const locked = busy || checking;
  async function submit() {
    if (processing.current || !remaining.length) return;
    if (remaining.some((f) => !f.title.trim())) { setError("Bitte gib jeder Datei einen Titel."); return; }
    processing.current = true; busyRef.current = true; setBusy(true); setError("");
    let failed = "";
    try {
      for (const item of remaining) {
        patch(item.key, { error: undefined });
        try {
          await runMaterialUpload({
            file: item.file, materialId: item.materialId,
            input: { ...value, title: item.title.trim(), moduleId, fileName: item.file.name, size: item.file.size },
            onPrepared: (material) => patch(item.key, { materialId: material.id }),
            onProgress: (stage, percent) => patch(item.key, { stage, percent }),
          });
          patch(item.key, { stage: "done", percent: 100 });
        } catch (err) { failed = errorText(err); patch(item.key, { error: errorText(err), stage: undefined }); }
      }
      if (failed) setError(failed === SIGNED_OUT ? failed : "Einige Dateien fehlen noch. Du kannst sie hier erneut hochladen.");
      onChange();
    } finally { processing.current = false; busyRef.current = false; setBusy(false); }
  }
  return (
    <Modal title={resume ? "Upload fortsetzen" : "PDFs hochladen"} guard={!allSaved && remaining.length > 0} closeDisabled={locked} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {resume && !files.length && <p className="dialog-lead">Wähle „{resume.fileName}“ erneut aus. Der angefangene Eintrag wird weitergeführt.</p>}
        {!allSaved && (
          <label
            className={"drop" + (dragging ? " is-dragging" : "") + (locked ? " is-disabled" : "") + (files.length ? " is-small" : "")}
            onDragOver={(e) => { e.preventDefault(); if (!locked) setDragging(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (!locked) void addFiles(Array.from(e.dataTransfer.files)); }}
          >
            <UploadCloud size={files.length ? 18 : 26} strokeWidth={1.75} aria-hidden="true" />
            <b>{checking ? "Dateien werden geprüft" : resume ? "Original-PDF auswählen" : files.length ? "Weitere PDFs auswählen" : "PDFs auswählen oder hierher ziehen"}</b>
            {!files.length && <span>{resume ? fileSize(resume.size) : "Bis 20 MB je Datei, mehrere auf einmal möglich"}</span>}
            <input aria-label="PDF-Dateien auswählen" type="file" accept="application/pdf,.pdf" multiple={!resume} disabled={locked} onChange={(e) => { const selected = Array.from(e.target.files || []); e.target.value = ""; void addFiles(selected); }} />
          </label>
        )}
        {files.length > 0 && (
          <ul className="queue">
            {files.map((item) => {
              const bad = !!(item.invalid || item.error), done = item.stage === "done", text = stageText(item);
              return (
                <li key={item.key} className={(bad ? "is-bad" : "") + (done ? " is-done" : "")}>
                  <span className="queue-icon" aria-hidden="true">{done ? <Check size={18} /> : bad ? <CircleAlert size={18} /> : <FileText size={18} strokeWidth={1.75} />}</span>
                  <div>
                    {done || item.invalid ? <b className="queue-title">{item.invalid ? item.file.name : item.title}</b> : (
                      <input aria-label={`Titel für ${item.file.name}`} required maxLength={300} disabled={busy || !!item.materialId} value={item.title} onChange={(e) => patch(item.key, { title: e.target.value })} />
                    )}
                    {item.stage && !done && !item.error && <progress aria-label={`Übertragung ${item.file.name}`} max={100} value={item.stage === "uploading" ? item.percent : item.stage === "verifying" ? 100 : undefined} />}
                    <p>
                      {!item.invalid && <span className="queue-file">{item.title.trim() === baseName(item.file) ? "" : `${item.file.name}, `}{fileSize(item.file.size)}</span>}
                      <span role="status">{text}</span>
                    </p>
                  </div>
                  {!item.materialId && !done && (
                    <button className="btn btn-quiet btn-icon" type="button" disabled={locked} aria-label={`${item.file.name} aus der Auswahl entfernen`} onClick={() => setFiles((previous) => previous.filter((f) => f.key !== item.key))}>
                      <X size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!resume && files.some((f) => !f.materialId && !f.invalid) && (
          <fieldset disabled={locked} className="plain-fieldset">
            <div className="fields">
              <TypeField label={files.length > 1 ? "Art, für alle Dateien" : "Art"} value={value.documentType} onChange={(documentType) => setValue({ ...value, documentType })} />
              <SemesterField value={value.semester} onChange={(semester) => setValue({ ...value, semester })} />
            </div>
            <More><MoreFields value={value} setValue={setValue} materials={materials} /></More>
          </fieldset>
        )}
        {error && <Problem text={error} />}
        <div className="modal-actions">
          {allSaved ? (
            <button className="btn btn-main" type="button" onClick={onClose}>Fertig</button>
          ) : (
            <>
              <CancelButton disabled={locked}>{saved ? "Schließen" : "Abbrechen"}</CancelButton>
              {(!saved || remaining.length > 0) && (
                <button className="btn btn-main" disabled={locked || !remaining.length}>
                  {busy ? "Lädt hoch …" : remaining.some((f) => f.error) ? "Erneut versuchen" : remaining.length > 1 ? `${remaining.length} PDFs hochladen` : "Hochladen"}
                </button>
              )}
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}

export function EditDialog({ material, materials, onClose, onChange }: { material: Material; materials: Material[]; onClose: () => void; onChange: () => void }) {
  const [value, setValue] = useState<Metadata>({ title: material.title, documentType: material.documentType, semester: material.semester, description: material.description, relatedMaterialId: material.relatedMaterialId });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  return (
    <Modal title="Unterlage bearbeiten" closeDisabled={busy} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true); setError("");
          try { await request(`/${material.id}`, "PATCH", { ...value, version: material.version }); onChange(); onClose(); }
          catch (err) { setError(errorText(err)); }
          finally { setBusy(false); }
        }}
      >
        <fieldset className="plain-fieldset" disabled={busy}>
          <div className="fields">
            <Field label="Titel"><input required maxLength={300} value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} /></Field>
            <TypeField value={value.documentType} onChange={(documentType) => setValue({ ...value, documentType })} />
            <SemesterField value={value.semester} onChange={(semester) => setValue({ ...value, semester })} />
            <MoreFields value={value} setValue={setValue} materials={materials.filter((m) => m.id !== material.id)} />
          </div>
        </fieldset>
        {error && <Problem text={error} />}
        <div className="modal-actions">
          <CancelButton disabled={busy} />
          <button className="btn btn-main" disabled={busy}>{busy ? "Speichert …" : "Speichern"}</button>
        </div>
      </form>
    </Modal>
  );
}

const BLOCKERS_VISIBLE = 3;
/** The server refuses to delete a source that blocks still point to, so the dialog names them first. */
export function DeleteDialog({ material, tasks, onClose, onChange, editTask }: { material: Material; tasks: Task[]; onClose: () => void; onChange: () => void; editTask: (t: Task) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const keep = useRef<HTMLButtonElement>(null);
  const done = (t: Task) => Number(t.status === "erledigt");
  const users = tasks.filter((t) => t.sourceMaterialId === material.id).sort((a, b) => done(a) - done(b) || (a.date + a.time).localeCompare(b.date + b.time));
  // The safe answer has the focus, not the one that deletes.
  useEffect(() => keep.current?.focus(), []);
  async function remove() {
    setBusy(true); setError("");
    try { await request(`/${material.id}`, "DELETE", { version: material.version, confirm: true }); onChange(); onClose(); }
    catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <Modal title={users.length ? "Noch als Quelle verknüpft" : "Unterlage löschen?"} closeDisabled={busy} onClose={onClose}>
      <div className="modal-body">
        {users.length ? (
          <>
            <p>„{material.title}“ gehört zu {users.length === 1 ? "einem Lernblock" : `${users.length} Lernblöcken`}. Löschen geht erst, wenn du die Quelle dort entfernst.</p>
            <ul className="blockers">
              {users.slice(0, BLOCKERS_VISIBLE).map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => { onClose(); editTask(t); }}>
                    <b>{t.title}</b>
                    <span>{dayName(t.date)}, {t.time}{t.status === "erledigt" ? ", bearbeitet" : ""}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {users.length > BLOCKERS_VISIBLE && <p className="form-hint">Dazu {users.length - BLOCKERS_VISIBLE} weitere.</p>}
          </>
        ) : (
          <>
            <p>„{material.title}“ wird mit der Originaldatei endgültig gelöscht. Das lässt sich nicht rückgängig machen.</p>
            {error && <Problem text={error} />}
          </>
        )}
      </div>
      <div className="modal-actions">
        {users.length ? (
          <button ref={keep} type="button" className="btn btn-line" onClick={onClose}>Schließen</button>
        ) : (
          <>
            <button ref={keep} type="button" className="btn btn-line" disabled={busy} onClick={onClose}>Behalten</button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>{busy ? "Löscht …" : "Endgültig löschen"}</button>
          </>
        )}
      </div>
    </Modal>
  );
}
