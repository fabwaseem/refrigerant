/**
 * Database enums are snake_case; the UI is not.
 *
 * One conversion point so `under_review` never reaches a screen, and so the status
 * vocabulary in `status-badge.tsx` receives the same strings it registers.
 *
 * Every word is capitalised, not just the first: the registry holds "Under Review"
 * and "In Use", so sentence case would silently miss and fall back to a neutral tone
 * on statuses that are meant to read as warnings.
 */
export function humanise(value: string): string {
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const MONTH_YEAR = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
});

/** "Mar 2026 – Aug 2026" */
export function formatPeriodRange(start: string, end: string): string {
  return `${MONTH_YEAR.format(new Date(start))} – ${MONTH_YEAR.format(new Date(end))}`;
}
