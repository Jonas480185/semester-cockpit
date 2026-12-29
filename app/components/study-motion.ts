/** Short responses to changes in the mounted view. Never hold up the action or its focus. */
const active = new WeakMap<Element, Animation>();
function play(el: Element | null | undefined, frames: Keyframe[], duration: number) {
  if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  active.get(el)?.cancel();
  const animation = el.animate(frames, { duration, easing: "cubic-bezier(.22,.74,.3,1)" });
  active.set(el, animation);
  return animation;
}

export function settle(el: Element | null | undefined) {
  play(el, [{ opacity: 0.92, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], 220);
}

export function mark(el: Element | null | undefined) {
  play(el, [
    { transform: "scale(.6)", opacity: 0.4 },
    { transform: "scale(1.22)", opacity: 1, offset: 0.55 },
    { transform: "scale(1)" },
  ], 360);
}

export function lightUp(card: Element | null | undefined) {
  play(card?.querySelector(".light-flash"), [
    { opacity: 0, transform: "scaleX(.14)" },
    { opacity: 1, transform: "scaleX(.64)", offset: 0.38 },
    { opacity: 0, transform: "scaleX(1)" },
  ], 560);
}

export function transferLight(card: Element, origin: DOMRect) {
  const day = card.closest(".day");
  const glint = day?.querySelector<HTMLElement>(".day-glint");
  const light = card.querySelector(".light-source");
  if (!day || !glint || !light || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target = light.getBoundingClientRect(), offset = day.getBoundingClientRect();
  const at = (point: DOMRect) => `translate(${point.x - offset.x}px, ${point.y - offset.y}px)`;
  glint.style.color = getComputedStyle(card).getPropertyValue("--m-edge");
  play(glint, [
    // Stay faint while crossing text. Peak only on the edge of the newly opened card.
    { opacity: .12, transform: at(origin) + " scale(.5)" },
    { opacity: .12, transform: at(target), offset: .68 },
    { opacity: 1, transform: at(target), offset: .78 },
    { opacity: 0, transform: at(target) + " scale(1.3)" },
  ], 460);
  play(card.querySelector(".row-light"), [
    { opacity: 0 }, { opacity: 1 },
  ], 400);
}

export function finishDay(card: Element) {
  const light = play(card.querySelector(".ribbon-light"), [
    { opacity: 0, transform: "translateX(-22%) scaleY(.18)" },
    { opacity: 1, transform: "translateX(2%) scaleY(1.13)", offset: .62 },
    { opacity: 1, transform: "none" },
  ], 1250);
  if (!light) return;
  const seal = play(card.querySelector(".ribbon-seal"), [
    { opacity: 0, transform: "scale(.48)" },
    { opacity: 1, transform: "scale(1.12)", offset: .56 },
    { opacity: 1, transform: "scale(1)" },
  ], 1020);
  const check = play(card.querySelector(".ribbon-check"), [
    { strokeDashoffset: 76 }, { strokeDashoffset: 76, offset: .44 }, { strokeDashoffset: 0 },
  ], 1100);
  const controller = new AbortController();
  const stop = () => {
    light.cancel();
    seal?.cancel();
    check?.cancel();
    controller.abort();
  };
  const options = { signal: controller.signal };
  document.addEventListener("pointerdown", stop, options);
  document.addEventListener("keydown", stop, options);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", stop, options);
  void light.finished.then(() => controller.abort(), () => controller.abort());
}
