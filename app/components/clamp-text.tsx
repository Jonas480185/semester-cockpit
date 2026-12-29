"use client";
import { useLayoutEffect, useRef, useState } from "react";

/** Long agent texts stay short until asked. „Ganz lesen“ only exists while something is really cut off. */
export function ClampText({ text, lines, className = "" }: { text: string; lines: number; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false), [full, setFull] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || full) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, lines, full]);
  return (
    <>
      <p ref={ref} className={"clamp " + className + (full ? " is-full" : "")} style={{ "--lines": lines } as React.CSSProperties}>
        {text}
      </p>
      {(cut || full) && (
        <button type="button" className="link-button" aria-expanded={full} onClick={() => setFull(!full)}>
          {full ? "Weniger zeigen" : "Ganz lesen"}
        </button>
      )}
    </>
  );
}
