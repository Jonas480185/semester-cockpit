"use client";
import { useEffect, useRef, useState } from "react";
import { FileText, FileUp, UploadCloud } from "lucide-react";
import { materialTypes, type Material, type MaterialType } from "@/lib/material-model";
import { materialRequest as request } from "@/lib/material-upload-client";
import { materialHref } from "@/lib/material-link";
import type { Task } from "@/lib/model";
import { ActionMenu } from "./action-menu";
import { ClampText } from "./clamp-text";
import { SignIn } from "./problem";
import { DeleteDialog, EditDialog, UploadDialog, errorText, fileSize } from "./material-dialogs";

/** Fewer files are faster to read than to filter. */
const FILTER_FROM = 6;
type Dialog = { kind: "upload"; resume?: Material } | { kind: "edit" | "delete"; material: Material };

export function MaterialsPanel({ moduleId, tasks, revision, editTask, onChange }: { moduleId: string; tasks: Task[]; revision: number; editTask: (t: Task) => void; onChange: () => void }) {
  const [materials, setMaterials] = useState<Material[]>([]), [filter, setFilter] = useState<MaterialType | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [checking, setChecking] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null), [reloadIndex, setReloadIndex] = useState(0);
  const reload = () => setReloadIndex((n) => n + 1);
  useEffect(() => {
    let active = true;
    request<{ data: Material[] }>(`?moduleId=${encodeURIComponent(moduleId)}&includePending=true`)
      .then((result) => { if (active) { setMaterials(result.data); setError(""); } })
      .catch((err) => { if (active) setError(errorText(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [moduleId, revision, reloadIndex]);
  // The deleted row takes the focused menu button with it.
  const heading = useRef<HTMLHeadingElement>(null), removed = useRef(false);
  useEffect(() => {
    if (!removed.current) return;
    removed.current = false;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [materials]);
  const changed = () => { reload(); onChange(); };
  const own = materials.filter((m) => m.moduleId === moduleId),
    types = materialTypes.map((t) => [t, own.filter((m) => m.documentType === t).length] as const).filter(([, n]) => n > 0),
    filtering = own.length >= FILTER_FROM && types.length > 1,
    active = filtering && types.some(([t]) => t === filter) ? filter : null,
    shown = own.filter((m) => !active || m.documentType === active).sort((a, b) => Number(b.state === "pending") - Number(a.state === "pending"));
  const finish = async (m: Material) => {
    setChecking(m.id); setError("");
    try { await request(`/${m.id}/complete`, "POST", {}); changed(); }
    catch (err) { setError(errorText(err)); }
    finally { setChecking(null); }
  };
  const related = (m: Material) => [
    ...materials.filter((r) => r.id === m.relatedMaterialId),
    ...materials.filter((r) => r.relatedMaterialId === m.id && r.id !== m.relatedMaterialId && r.state === "ready"),
  ];
  return (
    <section className="library-card" aria-labelledby="materials-heading">
      <div className="section-line">
        <h2 id="materials-heading" ref={heading} tabIndex={-1}>Unterlagen</h2>
        {!loading && !!own.length && (
          <button type="button" className="btn btn-line" onClick={() => setDialog({ kind: "upload" })}>
            <UploadCloud size={18} strokeWidth={1.75} aria-hidden="true" />
            PDFs hochladen
          </button>
        )}
      </div>
      {error && (
        <div role="alert" className="section-alert has-action">
          <p>{error} <SignIn text={error} /></p>
          <button type="button" className="link-button" onClick={reload}>Erneut laden</button>
        </div>
      )}
      {filtering && (
        <div className="type-filter" role="group" aria-label="Nach Art filtern">
          {([[null, own.length], ...types] as [MaterialType | null, number][]).map(([t, n]) => (
            <button type="button" key={t ?? "alle"} aria-pressed={active === t} onClick={() => setFilter(t)}>{t ?? "Alle"} <span>{n}</span></button>
          ))}
        </div>
      )}
      {loading ? (
        <div className="loading files-loading" role="status">
          <span className="visually-hidden">Unterlagen werden geladen</span>
          {[0, 1].map((i) => <div key={i} aria-hidden="true"><i /><span><b /><b /></span></div>)}
        </div>
      ) : !own.length ? (
        !error && (
          <div className="section-empty">
            <p>Noch keine Unterlagen. Was du hier ablegst, kann auch dein Fachchat lesen.</p>
            <button type="button" className="btn btn-line" onClick={() => setDialog({ kind: "upload" })}>
              <UploadCloud size={18} strokeWidth={1.75} aria-hidden="true" />
              PDFs hochladen
            </button>
          </div>
        )
      ) : (
        <ul className="files">
          {shown.map((m) => {
            const pending = m.state === "pending";
            return (
              <li key={m.id} className={pending ? "is-pending" : undefined}>
                {pending ? <FileUp size={20} strokeWidth={1.75} aria-hidden="true" /> : <FileText size={20} strokeWidth={1.75} aria-hidden="true" />}
                <div className="file-text">
                  <div className="file-lead">
                    <h3>{pending ? m.title : <a target="_blank" rel="noopener noreferrer" href={materialHref(m.id)}>{m.title}</a>}</h3>
                    <p className="file-meta">{[m.documentType, m.semester, fileSize(m.size), pending && "Upload unvollständig"].filter(Boolean).join(" · ")}</p>
                  </div>
                  {m.description && <ClampText className="file-note" text={m.description} lines={2} />}
                  {related(m).map((r) => (
                    <p className="file-related" key={r.id}>Dazu: <a target="_blank" rel="noopener noreferrer" href={materialHref(r.id)}>{r.title}</a></p>
                  ))}
                </div>
                {pending && (
                  <div className="file-pending">
                    <button type="button" className="btn btn-line" disabled={!!checking} onClick={() => finish(m)}>{checking === m.id ? "Prüft …" : "Prüfen"}</button>
                    <button type="button" className="btn btn-line" disabled={!!checking} onClick={() => setDialog({ kind: "upload", resume: m })}>Fortsetzen</button>
                  </div>
                )}
                <ActionMenu
                  label={`Weitere Aktionen für ${m.title}`}
                  entries={[
                    !pending && { label: "Herunterladen", href: materialHref(m.id) + "&download=1" },
                    { label: "Bearbeiten", onSelect: () => setDialog({ kind: "edit", material: m }) },
                    { label: "Löschen", danger: true, onSelect: () => setDialog({ kind: "delete", material: m }) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {dialog?.kind === "upload" && <UploadDialog resume={dialog.resume} moduleId={moduleId} materials={materials} onClose={() => setDialog(null)} onChange={() => { setFilter(null); changed(); }} />}
      {dialog?.kind === "edit" && <EditDialog material={dialog.material} materials={materials} onClose={() => setDialog(null)} onChange={changed} />}
      {dialog?.kind === "delete" && <DeleteDialog material={dialog.material} tasks={tasks} editTask={editTask} onClose={() => setDialog(null)} onChange={() => { removed.current = true; changed(); }} />}
    </section>
  );
}
