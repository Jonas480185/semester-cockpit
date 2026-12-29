/** Only user actions trigger motion. Replacing the list or reloading it stays still. */
const active = new WeakMap<Element, Animation>();
function play(el: Element | null, frames: Keyframe[], duration: number) {
  if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  active.get(el)?.cancel();
  active.set(el, el.animate(frames, { duration, easing: "cubic-bezier(.2,.72,.26,1)" }));
}

export function changeWeek(scroller: HTMLElement | null, direction: number) {
  play(scroller?.querySelector(".tt-grid") ?? null, [
    { opacity: .68, transform: `translateX(${direction * 10}px)` },
    { opacity: 1, transform: "none" },
  ], 210);
}

/** Wait for the saved position, including a possible new group on the target day. */
export function land(day: HTMLElement | null, id: string) {
  if (!day) return;
  requestAnimationFrame(() => {
    const target = day.querySelector(`[data-ids~="${CSS.escape(id)}"] .tt-main`);
    if (!target) return;
    play(target, [
      { transform: "scale(.97)" },
      { transform: "scale(1.015)", offset: .48 },
      { transform: "none" },
    ], 340);
    play(target.querySelector(".tt-flash"), [
      { opacity: 0, transform: "translateX(-60%)" },
      { opacity: 1, transform: "translateX(-25%)", offset: .35 },
      { opacity: 0, transform: "translateX(60%)" },
    ], 540);
  });
}
