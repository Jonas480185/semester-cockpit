const NBSP = " ";

/**
 * Exact durations instead of rounded decimal hours: "45 Min.", "2 Std.", "1 Std. 30 Min.".
 * Number and unit are joined by a non-breaking space, so narrow columns wrap only
 * between the hour and the minute part. `compact` drops the trailing "Min." after
 * hours ("2 Std. 48") for very narrow columns such as the week strip.
 */
export function formatDuration(minutes: number, { compact = false } = {}) {
  const total = Math.round(Math.abs(minutes)),
    sign = minutes < 0 && total ? "−" : "",
    h = Math.floor(total / 60),
    m = total % 60;
  if (!h) return `${sign}${m}${NBSP}Min.`;
  return `${sign}${h}${NBSP}Std.${m ? ` ${m}${compact ? "" : `${NBSP}Min.`}` : ""}`;
}
