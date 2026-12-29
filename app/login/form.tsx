"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Field } from "../components/dialog";
import { reach } from "@/lib/request";

export default function LoginForm({ expired = false }: { expired?: boolean }) {
  const [busy, setBusy] = useState(false), [sentTo, setSentTo] = useState(""), [email, setEmail] = useState("");
  const [error, setError] = useState(expired ? "Dieser Link ist abgelaufen. Fordere einfach einen neuen an." : "");
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sentTo) done.current?.focus();
  }, [sentTo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const next = new URLSearchParams(window.location.search).get("next") || "/";
    try {
      const response = await reach("/auth/sign-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, next }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Die Anmeldung hat nicht geklappt.");
      setSentTo(email);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bitte versuche es erneut.");
    } finally {
      setBusy(false);
    }
  }
  if (sentTo)
    return (
      <>
        <div>
          <h1 ref={done} tabIndex={-1}>Schau in dein Postfach</h1>
          <p>Der Link an <b>{sentTo}</b> öffnet dein Cockpit, auch in einem anderen Browser.</p>
        </div>
        <button type="button" className="btn btn-line" onClick={() => setSentTo("")}>Andere Adresse oder neuer Link</button>
      </>
    );
  return (
    <>
      <h1>Anmelden</h1>
      <form onSubmit={submit} className="auth-form">
        {error && <p role="alert" className="section-alert">{error}</p>}
        <Field label="E-Mail">
          <input name="email" type="email" autoComplete="email" inputMode="email" placeholder="du@beispiel.de" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <button className="btn btn-main" disabled={busy}>{busy ? "Wird gesendet …" : "Weiter per E-Mail"}</button>
        <p className="auth-note">Auf diesem Gerät bleibst du angemeldet.</p>
      </form>
    </>
  );
}
