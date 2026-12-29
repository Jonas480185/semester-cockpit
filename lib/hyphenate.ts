import Hypher from "hypher";
import german from "hyphenation.de";

const engine = new Hypher(german);
export const SHY = "­";
// Frequent compound parts in study module names: break at the seam first ("Wirtschafts-informatik").
const modifiers = ["wirtschafts", "geschäfts", "rechnungs", "unternehmens", "betriebs", "volkswirtschafts", "informations", "finanzierungs", "investitions"];
const heads = ["informatik", "prozess", "wesens", "wesen", "bewertung", "management", "analyse", "systeme", "technik", "theorie", "mathematik", "engineering", "finanzierung", "planung", "controlling", "statistik", "algebra", "analysis", "wirtschaft", "recht", "steuer"];

/** Syllables from German patterns, merged so that no fragment is shorter than 3 (4 at the end). */
function syllables(part: string) {
  const out: string[] = [];
  for (const syllable of engine.hyphenate(part) as string[]) {
    if (out.length && out[out.length - 1].length < 3) out[out.length - 1] += syllable;
    else out.push(syllable);
  }
  if (out.length > 1 && out[out.length - 1].length < 4) out.splice(-2, 2, out[out.length - 2] + out[out.length - 1]);
  return out;
}
function hyphenateWord(word: string) {
  if (word.length < 8 || !/^[\p{L}]+$/u.test(word)) return word;
  const lower = word.toLowerCase(), cuts = new Set<number>();
  for (const m of modifiers) if (lower.startsWith(m) && lower.length - m.length >= 4) cuts.add(m.length);
  for (const h of heads) { const i = lower.indexOf(h, 4); if (i > 0 && lower.length - i >= 4) cuts.add(i); }
  const points = [0, ...[...cuts].sort((a, b) => a - b), word.length], parts: string[] = [];
  for (let i = 0; i < points.length - 1; i++) parts.push(word.slice(points[i], points[i + 1]));
  return parts.map(part => (part.length > (cuts.size ? 12 : 7) ? syllables(part).join(SHY) : part)).join(SHY);
}
/** Soft hyphens at sensible German break points; the browser breaks only there. */
export const softHyphenate = (text: string) => text.replace(/[\p{L}]+/gu, hyphenateWord);
/** Shorter labels for narrow blocks, best first: the title itself, without filler words, the longest word, the module code. */
export function labelCandidates(title: string, code: string) {
  const stripped = title.split(/\s+/).filter(w => !/^(für|und|des|der|die|das|im|in|von|zur|zum|&)$/i.test(w)).join(" ");
  const longest = [...title.split(/[\s,]+/)].sort((a, b) => b.length - a.length)[0] || "";
  return [...new Set([title, stripped, longest, code].filter(Boolean))];
}
