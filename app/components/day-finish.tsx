"use client";
import { useEffect, useId, useRef } from "react";
import { Clock3 } from "lucide-react";
import { moduleTones } from "@/lib/color";
import { daySummary } from "@/lib/day-plan";
import { formatDuration } from "@/lib/format-duration";
import type { Snapshot, Task } from "@/lib/model";
import { finishDay } from "./study-motion";

/** The day's subjects form one continuous ribbon, even if a subject occurred several times. */
function DayRibbon({ colors }: { colors: Set<string | undefined> }) {
  const id = useId();
  const tones = Array.from(colors, moduleTones);
  const paint = `url(#${id})`;
  return (
    <svg className="day-ribbon" viewBox="0 0 460 210" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="10%" y1="0%" x2="95%" y2="35%">
          {tones.map(({ edge, ink }, i) => (
            <stop key={i} offset={i / Math.max(tones.length - 1, 1)}
              stopColor={`light-dark(${edge[0]}, color-mix(in srgb, ${edge[1]} 60%, ${ink[1]}))`} />
          ))}
        </linearGradient>
        <filter id={id + "-blur"} x="-50%" y="-80%" width="200%" height="260%">
          <feGaussianBlur stdDeviation="13" />
        </filter>
        <g id={id + "-threads"} fill="none" stroke={paint}>
          {Array.from({ length: 19 }, (_, i) => (
            <path key={i} strokeOpacity={0.14 + i * 0.02} strokeWidth={i === 18 ? 1.8 : 0.85}
              d={`M-8 ${90 + i * 4} C100 ${245 - i * 6} 138 ${-56 + i * 5} 258 ${88 + i * 3} S412 ${172 - i * 9} 488 ${42 + i * 4}`} />
          ))}
        </g>
      </defs>
      <g className="ribbon-light">
        <g filter={`url(#${id}-blur)`} opacity=".9">
          <use href={`#${id}-threads`} />
          <circle cx="308" cy="105" r="52" stroke={paint} fill="none" strokeWidth="13" />
        </g>
        <use href={`#${id}-threads`} />
      </g>
      <g className="ribbon-seal" fill="none" stroke={paint}>
        <circle cx="308" cy="105" r="64" strokeOpacity=".36" />
        <circle cx="308" cy="105" r="51" fill="var(--surface)" fillOpacity=".94" strokeWidth="4" />
        <circle cx="308" cy="105" r="46" strokeOpacity=".26" />
        <path className="ribbon-check" d="m286 106 15 15 30-32" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function DayFinish({ data, tasks, date }: { data: Snapshot; tasks: Task[]; date: string }) {
  const card = useRef<HTMLElement>(null);
  const previous = useRef({ date, tasks });
  const complete = tasks.length > 0 && tasks.every(t => t.status === "erledigt");
  useEffect(() => {
    const before = previous.current;
    previous.current = { date, tasks };
    // Moving or removing the last open task can also leave only completed tasks.
    // Show the summary then, but reserve the animation for a real check-off.
    if (!complete || !card.current || date !== before.date) return;
    if (!before.tasks.some(t => t.status === "offen" && tasks.some(done => done.id === t.id))) return;
    if (document.activeElement === document.body) card.current.focus({ preventScroll: true });
    card.current.scrollIntoView({ block: "nearest", behavior: "instant" });
    finishDay(card.current);
  }, [tasks, date, complete]);
  if (!complete) return null;

  const colors = new Set(tasks.map(t => {
    const topic = data.topics.find(x => x.id === t.topicId);
    return data.modules.find(m => m.id === topic?.moduleId)?.color;
  }));
  const minutes = data.sessions.reduce((sum, s) => s.date === date && s.minutes > 0 ? sum + s.minutes : sum, 0);
  return (
    <section className="day-finish" ref={card} tabIndex={-1} role="status" aria-atomic="true">
      <DayRibbon colors={colors} />
      <h2>{daySummary(tasks)}</h2>
      {minutes > 0 && <p><Clock3 size={16} aria-hidden="true" />{formatDuration(minutes)} erfasst</p>}
    </section>
  );
}
