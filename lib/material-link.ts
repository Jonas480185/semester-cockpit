/** Original PDF in a new tab, at the page the block refers to. */
export const materialHref = (id: string, page?: number | null) =>
  `/api/materials/${encodeURIComponent(id)}/download?redirect=1${page ? `&page=${page}` : ""}`;
/** "S. 2–4", "Aufgabe 3 a)". The joiners and hard spaces keep each part on one line. */
export const sourcePlace = (t: { sourcePageStart?: number | null; sourcePageEnd?: number | null; sourceExercise?: string }) =>
  [
    t.sourcePageStart ? `S.\u00a0${t.sourcePageStart}${t.sourcePageEnd && t.sourcePageEnd !== t.sourcePageStart ? `\u2060–\u2060${t.sourcePageEnd}` : ""}` : "",
    t.sourceExercise ? `Aufgabe\u00a0${t.sourceExercise}` : "",
  ].filter(Boolean);
