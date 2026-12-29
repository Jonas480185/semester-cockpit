import type { ReactNode } from "react";
import { SIGNED_OUT } from "@/lib/request";

/** The way back in after the sign-in has expired. Opens beside this page, so nothing typed here gets lost. */
export function SignIn({ text }: { text: string }) {
  if (text !== SIGNED_OUT) return null;
  return <a className="sign-in" href="/login" target="_blank" rel="noopener">Anmelden<span className="visually-hidden"> in neuem Tab</span></a>;
}
/** An error inside a dialog or section, in words, with the sign-in when that is what helps. */
export function Problem({ text, children }: { text: string; children?: ReactNode }) {
  return <p className="section-alert" role="alert">{children ?? text}{" "}<SignIn text={text} /></p>;
}
