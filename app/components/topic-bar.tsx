import { CircleCheck, CircleDot } from "lucide-react";

/** The striped part is independent of the solid share used for the percentage. */
export function TopicBar({ total, confirmed, worked, compact = false }: { total: number; confirmed: number; worked: number; compact?: boolean }) {
  if (!total) return <p className="topic-bar-empty">Noch keine Themen</p>;
  return (
    <div className="topic-bar">
      <div className="topic-bar-track" aria-hidden="true">
        <span style={{ width: `${100 * confirmed / total}%` }} />
        <span className="worked" style={{ width: `${100 * worked / total}%` }} />
      </div>
      <p className="topic-bar-text">
        <span>
          <CircleCheck className={confirmed ? "is-confirmed" : undefined} size={14} aria-hidden="true" />
          <span>{confirmed}{compact ? <><span className="visually-hidden"> selbstständig</span> bestätigt</> : ` von ${total} selbstständig bestätigt`}</span>
        </span>
        <span>
          <CircleDot size={14} aria-hidden="true" />
          <span>{worked} bearbeitet{worked > 0 && <span className={compact ? "visually-hidden" : undefined}>, Nachweis offen</span>}</span>
        </span>
        {compact && <span>{total === 1 ? "1 Thema" : `${total} Themen`}</span>}
      </p>
    </div>
  );
}
