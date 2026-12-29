import { Fragment, type ReactNode } from "react";
import { safeMarkdownHref } from "@/lib/agent-document-model";

const INLINE = /(\[[^\]\n]+\]\([^\s)]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|(?<![\p{L}\p{N}*])\*[^*\s][^*\n]*\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_[^_\s][^_\n]*_(?![\p{L}\p{N}_]))/gu;
function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const href = safeMarkdownHref(link[2]);
      return href ? (
        <a key={i} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">{link[1]}</a>
      ) : (
        <Fragment key={i}>{link[1]} (Link gesperrt)</Fragment>
      );
    }
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 4 && part.startsWith("~~") && part.endsWith("~~")) return <del key={i}>{part.slice(2, -2)}</del>;
    if (part.length > 2 && /^([*_])[^*_\s].*\1$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}
/** Agents often write one statement per line, so a line break stays a line break. */
const lines = (rows: string[]) => rows.map((row, i) => <Fragment key={i}>{i > 0 && <br />}{inline(row.trim())}</Fragment>);

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/, HEADING = /^(#{1,6})\s+(.+)$/, FENCE = /^\s*(`{3,}|~{3,})/, RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const cellsOf = (row: string) => row.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, "|"));
/** A table needs a complete separator line with as many cells as the header. "P(A|B)" above a list is ordinary text. */
const isTable = (rows: string[], i: number) => {
  const separator = rows[i + 1] ?? "";
  return rows[i].includes("|") && separator.includes("|") && !ITEM.test(rows[i]) && cellsOf(separator).every((c) => /^:?-+:?$/.test(c)) && cellsOf(separator).length === cellsOf(rows[i]).length;
};
type Item = { text: string[]; ordered: boolean; start: number; children: Item[]; indent: number };

/** "Phase: Grundlagen" with a short plain label. The value may be empty. */
const PAIR = /^([\p{Lu}][\p{L}\p{N} /-]{1,27}):(?:\s+(.*))?$/u;
const longDate = (value: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"));
function pairs(items: Item[]) {
  if (items.length < 3 || items.some((x) => x.ordered || x.children.length || x.text.length > 1)) return null;
  const rows = items.map((x) => PAIR.exec(x.text[0]));
  return rows.every(Boolean) ? rows.map((m) => [m![1], (m![2] ?? "").trim()] as const) : null;
}
function List({ items }: { items: Item[] }) {
  const facts = pairs(items);
  if (facts)
    return (
      <dl className="md-facts">
        {facts.map(([label, value], i) => (
          <div key={i}>
            <dt>{label}</dt>
            <dd>{!value ? <span className="md-none">nicht eingetragen</span> : /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? longDate(value) : /-ID$/.test(label) ? <code>{value}</code> : inline(value)}</dd>
          </div>
        ))}
      </dl>
    );
  const body = items.map((item, i) => {
    const task = /^\[([ xX])\]\s+(.*)$/.exec(item.text[0]), done = task && task[1] !== " ";
    return (
      <li key={i} className={task ? "md-task" + (done ? " is-done" : "") : undefined}>
        {task && <span className="visually-hidden">{done ? "Erledigt: " : "Offen: "}</span>}
        {lines(task ? [task[2], ...item.text.slice(1)] : item.text)}
        {!!item.children.length && <List items={item.children} />}
      </li>
    );
  });
  return items[0].ordered ? <ol start={items[0].start}>{body}</ol> : <ul>{body}</ul>;
}

/** Safe React nodes only: raw HTML stays text, images never make automatic remote requests. */
export function MarkdownView({ content }: { content: string }) {
  const rows = content.split(/\r?\n/), nodes: ReactNode[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.trim()) continue;
    const fence = FENCE.exec(row);
    if (fence) {
      const code: string[] = [];
      while (i + 1 < rows.length && !rows[i + 1].trim().startsWith(fence[1])) code.push(rows[++i]);
      if (i + 1 < rows.length) i++;
      nodes.push(<pre key={i} tabIndex={0}><code>{code.join("\n")}</code></pre>);
      continue;
    }
    const heading = HEADING.exec(row);
    if (heading) {
      const text = inline(heading[2]);
      // The page and the file title sit above; sections carry the third level.
      nodes.push(heading[1].length <= 2 ? <h3 key={i}>{text}</h3> : heading[1].length === 3 ? <h4 key={i}>{text}</h4> : <h5 key={i}>{text}</h5>);
      continue;
    }
    if (RULE.test(row)) {
      nodes.push(<hr key={i} />);
      continue;
    }
    if (isTable(rows, i)) {
      const headers = cellsOf(row), cells: string[][] = [];
      i++;
      while (i + 1 < rows.length && rows[i + 1].includes("|") && rows[i + 1].trim()) cells.push(cellsOf(rows[++i]));
      nodes.push(
        <div className="md-table" key={i} tabIndex={0} role="group" aria-label={`Tabelle: ${headers.join(", ")}`}>
          <table>
            <thead><tr>{headers.map((h, n) => <th key={n} scope="col">{inline(h)}</th>)}</tr></thead>
            <tbody>{cells.map((line, n) => <tr key={n}>{line.map((cell, c) => <td key={c}>{inline(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (ITEM.test(row)) {
      const root: Item[] = [], open: Item[] = [];
      for (; i < rows.length; i++) {
        const m = ITEM.exec(rows[i]);
        if (m && !RULE.test(rows[i])) {
          const indent = m[1].replace(/\t/g, "    ").length, ordered = /\d/.test(m[2]);
          while (open.length && open[open.length - 1].indent >= indent) open.pop();
          const siblings = open.length ? open[open.length - 1].children : root;
          if (siblings.length && siblings[0].ordered !== ordered && !open.length) break;
          const item: Item = { text: [m[3]], ordered, start: ordered ? Number.parseInt(m[2], 10) : 1, children: [], indent };
          siblings.push(item);
          open.push(item);
        } else if (rows[i].trim() && /^\s{2,}/.test(rows[i]) && open.length && !FENCE.test(rows[i])) {
          open[open.length - 1].text.push(rows[i]); // indented continuation of the item above
        } else break;
      }
      i--;
      nodes.push(<List key={i} items={root} />);
      continue;
    }
    if (/^\s*>/.test(row)) {
      const quote = [row];
      while (/^\s*>/.test(rows[i + 1] ?? "")) quote.push(rows[++i]);
      nodes.push(<blockquote key={i}><MarkdownView content={quote.map((q) => q.replace(/^\s*>\s?/, "")).join("\n")} /></blockquote>);
      continue;
    }
    const text = [row];
    for (let next = rows[i + 1]; next?.trim() && !HEADING.test(next) && !FENCE.test(next) && !ITEM.test(next) && !RULE.test(next) && !/^\s*>/.test(next) && !isTable(rows, i + 1); next = rows[i + 1]) {
      text.push(next);
      i++;
    }
    nodes.push(<p key={i}>{lines(text)}</p>);
  }
  return <div className="md">{nodes}</div>;
}
