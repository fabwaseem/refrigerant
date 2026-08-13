/**
 * Quantity formatting.
 *
 * Refrigerant masses are the product's core unit of truth, so they are
 * formatted in exactly one place. Spec §28 requires tabular numerals and
 * precise presentation; spec §2.1 requires the unit to always travel with
 * the number.
 */

const KG = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const KG_PRECISE = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INTEGER = new Intl.NumberFormat("en-GB");

export function formatKg(value: number, precise = false): string {
  return precise ? KG_PRECISE.format(value) : KG.format(value);
}

/** Signed variance, e.g. "-1.6" / "+0.4". Zero renders unsigned. */
export function formatDelta(value: number, precise = false): string {
  const formatted = formatKg(Math.abs(value), precise);
  if (value === 0) return formatted;
  return `${value > 0 ? "+" : "−"}${formatted}`;
}

export function formatCount(value: number): string {
  return INTEGER.format(value);
}

export function formatPercent(value: number, fractionDigits = 1): string {
  return `${value.toFixed(fractionDigits)}%`;
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_SHORT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
});

const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export function formatDateShort(iso: string): string {
  return DATE_SHORT.format(new Date(iso));
}

export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return `${DATE.format(new Date(iso))} · ${TIME.format(new Date(iso))}`;
}
