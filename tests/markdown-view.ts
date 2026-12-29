import "./local-only";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownView } from "../app/components/markdown-view";
const html = (content: string) => renderToStaticMarkup(createElement(MarkdownView, { content }));
const has = (content: string, ...parts: string[]) => { const out = html(content); for (const p of parts) assert.ok(out.includes(p), `${p}\n  fehlt in ${out}`); return out; };

// Nesting, numbering and continuation lines survive.
has("- a\n  - b\n    - c\n- d", "<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>");
has("3. drei\n4. vier", '<ol start="3"><li>drei</li><li>vier</li></ol>');
has("- eins\n  weiter\n- zwei", "<li>eins<br/>weiter</li><li>zwei</li>");
has("- a\n1. b", "<ul><li>a</li></ul>", "<ol start=\"1\"><li>b</li></ol>");
// Checkboxes say their state in words.
has("- [x] fertig\n- [ ] offen", "Erledigt: ", "Offen: ", "is-done");
// One statement per line stays one per line; a blank line starts a paragraph.
has("eins\nzwei\n\ndrei", "<p>eins<br/>zwei</p><p>drei</p>");
has("---", "<hr/>");
has("**fett** und *schräg* und ~~weg~~", "<strong>fett</strong>", "<em>schräg</em>", "<del>weg</del>");
// Identifiers and formulas are no emphasis.
for (const plain of ["snake_case_name", "2*3*4", "topic_id und task_id"]) assert.ok(!/<em>/.test(html(plain)), plain);
has("> eins\n> zwei", "<blockquote>", "eins<br/>zwei");
has("| A | B |\n| --- | --- |\n| 1 | `2` |", "<th scope=\"col\">A</th>", "<td><code>2</code></td>");
// A pipe in ordinary text above a list is no table: nothing may disappear.
const bayes = has("Bedingt: P(A|B)\n- erster Punkt\n- zweiter Punkt", "<p>Bedingt: P(A|B)</p>", "<li>erster Punkt</li>", "<li>zweiter Punkt</li>");
assert.ok(!bayes.includes("<table"));
for (const plain of ["Betrag |x|\n---\nText", "|x| kleiner 1\n-- so ist es", "| A | B |\n| --- |\n| 1 | 2 |"]) assert.ok(!html(plain).includes("<table"), plain);
has("|x| kleiner 1\n-- so ist es", "|x| kleiner 1", "-- so ist es");
// Alignment marks, missing outer pipes and an escaped pipe in a cell are still tables.
has("A | B\n:-- | --:\n1 | 2", "<th scope=\"col\">B</th>", "<td>2</td>");
has("| P(A\\|B) | n |\n|---|---|\n| 1 | 2 |", "<th scope=\"col\">P(A|B)</th>", "<td>2</td>");
has("```sql\nSELECT *\n- kein Punkt\n```\nText", "SELECT *\n- kein Punkt", "<p>Text</p>");
// A status list reads as label and value, an ordinary list with colons in it does not.
has("- Phase: Grundlagen\n- Nächster Schritt: \n- Aktualisiert am: 2026-12-17", "<dt>Phase</dt><dd>Grundlagen</dd>", "nicht eingetragen", "17. Dezember 2026");
has("- Phase: Grundlagen\n- einfach so\n- Ziel: x", "<ul>");
assert.ok(!html("- Eins: a\n- Zwei: b").includes("<dl"));
// Nothing from a file becomes markup or a request.
for (const evil of ["<img src=x onerror=alert(1)>", "- <script>alert(1)</script>", "> [x](javascript:alert(1))", "![p](https://external.invalid/p)", "- A: <b>x</b>\n- B: y\n- C: z"]) {
  const out = html(evil);
  assert.ok(!/<(img|script|b)[ >]/.test(out) && !out.includes('href="javascript'), out);
}
// Broken input ends.
for (const odd of ["- ", "1.", "```", "|", ">", "*", "**", "- [ ]", "\t- x\n- y", "  - tief\n- flach\n    - sehr tief"]) html(odd);
console.log("Markdown reader: nesting, status lists, line breaks and safety checks passed.");
