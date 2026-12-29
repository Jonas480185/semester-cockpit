import { useSyncExternalStore } from "react";

const PHONE = "(max-width: 760px)";
const subscribe = (run: () => void) => {
  const q = matchMedia(PHONE);
  q.addEventListener("change", run);
  return () => q.removeEventListener("change", run);
};
/** The same width at which the stylesheets switch to the phone layout. For cases where the order or amount of content changes, not just its look. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches, () => false);
