import { timeMinutes } from "./timetable";

/** Reine Darstellungsregeln des Stundenplans: Raster, Zeilen im Block, Trefferflächen. Nichts hier schreibt. */

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The grid runs from 10 to 21 and grows only as far as the entries need it, in whole hours. */
export function gridHours(items: { start: string; end: string }[], base: [number, number] = [10, 21]): [number, number] {
  return items.reduce<[number, number]>((r, b) => {
    const overnight = b.start.slice(0, 10) !== b.end.slice(0, 10), endsAtMidnight = overnight && b.end.slice(11, 16) === "00:00";
    const from = overnight && !endsAtMidnight ? 0 : Math.floor(timeMinutes(b.start.slice(11, 16)) / 60);
    const to = overnight ? 24 : Math.ceil(timeMinutes(b.end.slice(11, 16)) / 60);
    return [Math.min(r[0], from), Math.max(r[1], to)];
  }, base);
}

const german = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
/** "14. bis 20. Dezember", across months "28. Dezember bis 3. Januar"; the year only when it is not the current one. */
export function weekTitle(start: string, end: string, year: string, month: "long" | "short" = "long") {
  const [a, b] = [start.slice(0, 7), end.slice(0, 7)];
  const first = a === b ? `${Number(start.slice(8))}.` : german(start, { day: "numeric", month });
  return `${first} bis ${german(end, { day: "numeric", month })}${end.slice(0, 4) !== year && start.slice(0, 4) !== year ? ` ${end.slice(0, 4)}` : ""}`;
}

/** Invisible growth of a small touch target, never past the middle of the gap to its neighbours. */
export function hitGrowth(height: number, gapAbove: number, gapBelow: number, target = 44) {
  const need = Math.max(0, target - height), above = Math.max(0, gapAbove / 2), below = Math.max(0, gapBelow / 2);
  const down = Math.min(need - Math.min(need / 2, above), below);
  return { up: Math.min(need - down, above), down };
}

/** Blocks in the order they start, with their true place in pixels. Side by side ones share a row through left and width. */
export type Box = { start: number; end: number; top: number; height: number; left: number; width: number };
export const BLOCK_MIN = 18, SEAM = 2;
/**
 * Keeps every block tall enough for one line and a seam to the next one. A quarter of an hour is lower than a line,
 * so the block after it starts a few pixels later; its own end stays where it was. The time is written in the block.
 */
export function settleBoxes<T extends Box>(boxes: T[]): T[] {
  const done: T[] = [];
  for (const box of [...boxes].sort((a, b) => a.start - b.start || a.left - b.left)) {
    const above = done.filter((b) => b.end <= box.start && b.left < box.left + box.width - 0.01 && box.left < b.left + b.width - 0.01);
    const top = Math.max(box.top, ...above.map((b) => b.top + b.height + SEAM));
    done.push({ ...box, top, height: Math.max(BLOCK_MIN, box.top + box.height - SEAM - top) });
  }
  return done;
}

/* --------------------------------------------------------------------------
   Was in einen Block passt. Gemessen wird echter Text, gezeigt werden nur ganze
   Zeilen und nur ganze Wörter. Fest ist die Reihenfolge: Name und Beginn immer,
   dann der Zustand, dann das Thema. Fehlt Platz, geht zuerst das Thema.
   -------------------------------------------------------------------------- */
export const TITLE_LINE = 18, SUB_LINE = 16;
const PAD_MAX = 6, PAD_TOP = 4, PAD_BOTTOM = 6, GAP = 6;
/** Below this height the air above and below gives way, so 45 minutes still carry a second line. */
const TIGHT = 44, TIGHT_PAD = 2;
/** From this inner width on the start stands to the right of the name, below it on a line of its own. */
const WIDE = 188;
/** title: 15 px, small: the same name at 13 px, sub: 13 px. */
export type TextRole = "title" | "small" | "sub";
type Measure = (text: string, role: TextRole) => number;
export type Detail = {
  key: string;
  /** Wordings from complete to shortest; the first one that fits on a line is used. */
  options: string[];
  /** The lowest is shown first when there is little room; below 0 it is never left out for being too long. */
  priority: number;
  wrap?: boolean;
  /** Room for an icon at the start of the line. */
  indent?: number;
};
export type FitInput = {
  width: number;
  height: number;
  /** The full name first, the module code last. */
  names: string[];
  start: string;
  /** Lines under the name when the start already stands beside it: "bis 11:30". */
  beside: Detail[];
  /** Lines when the time has a line of its own: "10:00–11:30". */
  below: Detail[];
  /** A long own title of an event may end in „…“ on its second line. */
  clip?: boolean;
  /** Width of the signs in front of or behind the name: done, lecture, warning. */
  icons: number;
  mark?: number;
};
export type Fit = {
  title: string;
  titleLines: 1 | 2;
  small: boolean;
  /** Where the start stands. Only blocks too narrow even for the code have none. */
  start: "beside" | "below" | "none";
  details: { key: string; text: string; lines: number }[];
  pad: number;
  /** The warning sign is left out before the name gets cut. */
  mark: boolean;
  /** Set upright when even the module code is wider than the block. */
  upright: boolean;
};
/** Lines a text needs when only whole words are allowed, 0 when a word is wider than the line. */
export function wordLines(text: string, width: number, role: TextRole, measure: Measure) {
  let lines = 1, line = "";
  for (const word of text.split(/\s+/)) {
    if (measure(word, role) > width) return 0;
    const next = line ? `${line} ${word}` : word;
    if (measure(next, role) <= width) line = next;
    else { lines++; line = word; }
  }
  return lines;
}
/** Neighbouring columns are equally wide, so either all of them carry the warning sign or none. */
const MARKED = 42;
export function fitBlock(input: FitInput, measure: Measure): Fit {
  const { height, names } = input, width = Math.max(0, input.width), full = names[0], code = names[names.length - 1];
  const plain = { titleLines: 1 as const, small: false, details: [], mark: false, upright: false };
  if (width > 0 && measure(code, "small") > width && measure(code, "title") + 2 * PAD_MAX <= height) {
    const title = names.find((n) => measure(n, "title") + 2 * PAD_MAX <= height)!;
    return { ...plain, title, start: "none", pad: PAD_MAX, upright: true };
  }
  const time = measure(input.start, "sub") + GAP, tight = height < TIGHT, budget = height - (tight ? TIGHT_PAD : PAD_TOP + PAD_BOTTOM);
  const marked = !!input.mark && width >= MARKED && measure(code, "small") <= width - input.icons - input.mark;
  const roomWith = (mark: boolean) => width - input.icons - (mark ? input.mark! : 0);
  const roles: TextRole[] = height < 24 ? ["small"] : ["title", "small"];
  const oneLine = (list: string[], room: number) => {
    for (const title of list) for (const role of roles) if (measure(title, role) <= room) return { title, small: role === "small" };
  };
  const pad = (used: number) => Math.max(0, Math.min(PAD_MAX, (height - used) / 2));
  // Room for a single line: name and start side by side, the code when the name is too long for that.
  if (budget < TITLE_LINE + SUB_LINE) {
    for (const mark of marked ? [true, false] : [false]) {
      const hit = oneLine(names, roomWith(mark) - time);
      if (hit) return { ...plain, ...hit, start: "beside", pad: pad(TITLE_LINE), mark };
    }
    return { ...plain, title: code, small: true, start: "none", pad: pad(TITLE_LINE) };
  }
  const room = roomWith(marked);
  const twoLines = (space: number, clip = false) => {
    if (tight || budget < 2 * TITLE_LINE + (clip ? SUB_LINE : 0)) return;
    for (const role of roles) { const n = wordLines(full, space, role, measure); if (n && (n <= 2 || clip)) return { title: full, small: role === "small", titleLines: 2 as const }; }
  };
  const wide = width >= WIDE;
  const beside = wide ? oneLine([full], room - time) ?? twoLines(room - time) : undefined;
  const below = beside ? undefined : oneLine([full], room) ?? (budget >= 2 * TITLE_LINE + SUB_LINE ? twoLines(room) : undefined) ?? (input.clip ? twoLines(room, true) : undefined);
  const head = beside ?? below ?? oneLine(names, wide ? room - time : room) ?? { title: code, small: true };
  const start = beside || (!below && wide) ? "beside" : "below", titleLines = "titleLines" in head ? 2 : 1;
  const details = start === "beside" ? input.beside : input.below;
  let rows = Math.floor((budget - titleLines * TITLE_LINE) / SUB_LINE);
  const chosen = new Map<string, { text: string; lines: number }>(), ranked = details.filter((d) => d.options.length).sort((a, b) => a.priority - b.priority);
  for (const d of ranked) {
    if (rows < 1) break;
    const space = width - (d.indent ?? 0), whole = d.options.find((o) => measure(o, "sub") <= space);
    // Cut at the end is fine for a topic or a place, as long as whole words are left to read.
    const words = d.options[0]?.split(/\s+/) ?? [], lead = words[0]?.length < 10 ? words.slice(0, 2).join(" ") : words[0], readable = d.wrap && measure(lead + "…", "sub") <= space;
    const text = whole ?? (readable ? d.options[0] : d.priority < 0 ? d.options[d.options.length - 1] : undefined);
    if (!text) continue;
    chosen.set(d.key, { text, lines: 1 });
    rows--;
  }
  for (const d of ranked) {
    const c = chosen.get(d.key), lines = c && d.wrap && rows > 0 ? wordLines(d.options[0], width, "sub", measure) : 0;
    if (!c || lines < 2) continue;
    const more = Math.min(rows, lines - 1, 3);
    c.lines += more; c.text = d.options[0]; rows -= more;
  }
  const shown = details.flatMap((d) => (chosen.has(d.key) ? [{ key: d.key, ...chosen.get(d.key)! }] : []));
  const used = titleLines * TITLE_LINE + shown.reduce((s, d) => s + d.lines * SUB_LINE, 0);
  return { title: head.title, small: head.small, titleLines, start, details: shown, pad: pad(used), mark: marked, upright: false };
}

/**
 * Heights of the stones of one day. Every stone is tall enough for its code; long ones give way first.
 * What still finds no room is counted in one last stone instead of becoming nameless splinters.
 */
export function stoneHeights(minutes: number[], { scale, room, min, gap }: { scale: number; room: number; min: number; gap: number }): { heights: number[]; rest: number } {
  const fits = Math.max(1, Math.floor((room + gap) / (min + gap))), shown = minutes.length > fits ? minutes.slice(0, fits - 1) : minutes, rest = minutes.length - shown.length;
  const wanted = shown.map((m) => Math.max(min, Math.round(m * scale) - gap));
  const spare = room - (shown.length + (rest ? 1 : 0)) * (min + gap) + gap, extra = wanted.reduce((sum, h) => sum + h - min, 0);
  return { heights: extra > spare ? wanted.map((h) => min + Math.floor(((h - min) * spare) / extra)) : wanted, rest };
}

export type Overlap = { ids: string[]; names: string[]; from: string; to: string };
/** Pairs that share a block become one group, so three blocks at once read as one statement instead of three. */
export function overlapGroups(pairs: Overlap[]): Overlap[] {
  const groups: Overlap[] = [];
  for (const pair of pairs) {
    const hits = groups.filter((g) => pair.ids.some((id) => g.ids.includes(id))), merged: Overlap = { ids: [], names: [], from: pair.from, to: pair.to };
    for (const part of [...hits, pair]) {
      part.ids.forEach((id, i) => { if (!merged.ids.includes(id)) { merged.ids.push(id); merged.names.push(part.names[i]); } });
      if (part.from < merged.from) merged.from = part.from;
      if (part.to > merged.to) merged.to = part.to;
    }
    if (hits.length) { groups[groups.indexOf(hits[0])] = merged; hits.slice(1).forEach((g) => groups.splice(groups.indexOf(g), 1)); }
    else groups.push(merged);
  }
  return groups;
}
export const nameList = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`);
