// Some chat agents drop the spaces between words in long tool arguments
// ("HerbststoffbisAnfangJanuar"). Such text is unreadable in the cockpit and is
// imitated by later agent writes, so writes that introduce it are rejected with
// the affected words, letting the agent resend readable text.
//
// Only words that are new compared with the previous text count. Older stored
// text therefore never blocks an unrelated change such as marking a block done.

const JOINT = /[a-zäöüß][A-ZÄÖÜ]/g; // "bisAnfang", "belegteBPM"
const PUNCT = /[,;][A-Za-zÄÖÜäöüß]/g; // ",ohne", ";ab"
// IDs, URLs, code and similar tokens are never prose.
const TECHNICAL = /:\/\/|^www\.|[`_@=#<>{}\\|]|^[a-z0-9]+(?:-[a-z0-9]+)+[.,;:)]?$/;

function tokenScore(token: string) {
  if (token.length < 12 || TECHNICAL.test(token)) return 0;
  return (token.match(JOINT)?.length ?? 0) + (token.match(PUNCT)?.length ?? 0);
}

/** Words without spaces that are new in `text` compared with `previous`; empty if the text is fine. */
export function gluedWords(text: string, previous = ""): string[] {
  const known = new Set(previous.split(/\s+/));
  const words: string[] = [];
  let score = 0;
  for (const token of text.split(/\s+/)) {
    if (!token || known.has(token)) continue;
    const s = tokenScore(token);
    // A single brand name such as "PowerPoint" scores 1 and is ignored.
    if (s < 2) continue;
    score += s;
    words.push(token);
  }
  return score >= 4 ? words : [];
}

export function gluedMessage(words: string[], field?: string) {
  const shown = words
    .slice(0, 3)
    .map((w) => `„${w.length > 60 ? w.slice(0, 57) + "…" : w}“`)
    .join(", ");
  return (
    `Text ohne Leerzeichen zwischen den Wörtern erkannt${field ? ` (${field})` : ""}: ${shown}. ` +
    "Bitte mit normalen Leerzeichen zwischen allen Wörtern erneut senden. Es wurde nichts gespeichert."
  );
}
