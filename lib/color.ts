import type { CSSProperties } from "react";

/* --------------------------------------------------------------------------
   Fachfarben: aus der einen Datenfarbe werden in OKLCH alle Töne gerechnet,
   die Blöcke, Balken und Fachtexte brauchen. Garantien (tests/module-tones.ts):
   Weiß auf der Fläche ≥ 4,6, Fachtext auf zarter Fläche ≥ 4,5, Rand ≥ 3.
   -------------------------------------------------------------------------- */
type Lch = { l: number; c: number; h: number };
const FALLBACK = "#6955d8";
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const channels = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
};
function toLch([r, g, b]: number[]): Lch {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, q), h: Math.atan2(q, a) };
}
const toRgb = ({ l, c, h }: Lch) => {
  const a = c * Math.cos(h), b = c * Math.sin(h),
    x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
};
/** Lowers chroma until the colour exists in sRGB, then rounds to hex. */
const hexOf = (l: number, c: number, h: number) => {
  const fits = (v: number[]) => v.every((x) => x >= -0.0001 && x <= 1.0001);
  let chroma = c, rgb = toRgb({ l, c: chroma, h });
  while (!fits(rgb) && chroma > 0) rgb = toRgb({ l, c: (chroma = Math.max(0, chroma - 0.002)), h });
  return "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, "0")).join("");
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [a, b].map((hex) => { const [r, g, bl] = channels(hex)!; return 0.2126 * r + 0.7152 * g + 0.0722 * bl + 0.05; });
  return Math.max(x, y) / Math.min(x, y);
};
export type ModuleTones = { fill: string; past: string; tint: [string, string]; done: [string, string]; edge: [string, string]; ink: [string, string] };
/** Suggested subject colours for new modules, far enough apart to tell them from each other in the timetable. */
export const modulePalette = ["#3b6fd8", "#2f8f86", "#c97a2b", "#8a5bc4", "#c2527a", "#5f8f3a", "#5b6b86", "#b34a3c"];
const cache = new Map<string, ModuleTones>();
/** Pairs are [light theme, dark theme]; fill and past are the same in both. */
export function moduleTones(color?: string | null): ModuleTones {
  const key = color && channels(color) ? color : FALLBACK;
  const known = cache.get(key);
  if (known) return known;
  const { c, h } = toLch(channels(key)!);
  let l = 0.58, fill = hexOf(l, c, h);
  while (l > 0.2 && contrast(fill, "#ffffff") < 4.6) fill = hexOf((l -= 0.005), c, h);
  const tones: ModuleTones = {
    fill,
    past: hexOf(l - 0.09, c * 0.92, h),
    tint: [hexOf(0.955, Math.min(c * 0.25, 0.03), h), hexOf(0.265, Math.min(c * 0.3, 0.035), h)],
    done: [hexOf(0.905, Math.min(c * 0.5, 0.06), h), hexOf(0.335, Math.min(c * 0.5, 0.06), h)],
    edge: [hexOf(0.62, c, h), hexOf(0.64, c, h)],
    ink: [hexOf(0.42, c * 0.85, h), hexOf(0.85, c * 0.65, h)],
  };
  cache.set(key, tones);
  return tones;
}
/** Inline variables for an element with the class `m`; the stylesheet picks the pair for the active theme. */
export function toneStyle(color?: string | null): CSSProperties {
  const t = moduleTones(color);
  return {
    "--m-fill": t.fill, "--m-past": t.past,
    "--m-tint-l": t.tint[0], "--m-tint-d": t.tint[1],
    "--m-done-l": t.done[0], "--m-done-d": t.done[1],
    "--m-edge-l": t.edge[0], "--m-edge-d": t.edge[1],
    "--m-ink-l": t.ink[0], "--m-ink-d": t.ink[1],
  } as CSSProperties;
}
