/**
 * Exact fixed-point arithmetic for refrigerant masses.
 *
 * DATA_MODEL §1 pins quantities at `numeric(14,3)`. JavaScript numbers cannot
 * represent 0.1, so `0.1 + 0.2 !== 0.3` — a ledger that adds masses as floats drifts,
 * and a drifting ledger is worthless for verification.
 *
 * Everything here works in **integer milligrams-of-a-kilogram** (scale 3) using
 * bigint, and only converts back to a decimal string at the boundary. Postgres returns
 * `numeric` as a string precisely so this conversion is lossless; parsing it into a
 * float first would throw the precision away before we ever got here.
 */

const SCALE = 3;
const FACTOR = 1000n;

export type Decimal = bigint;

export function parseDecimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return 0n;

  const text = typeof value === "number" ? formatFromNumber(value) : value.trim();

  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new Error(`"${text}" is not a valid decimal quantity`);
  }

  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");

  if (fraction.length > SCALE) {
    // Refuse rather than round: silently dropping a digit from a mass is exactly the
    // class of bug this module exists to prevent.
    const significant = fraction.slice(SCALE).replace(/0+$/, "");
    if (significant.length > 0) {
      throw new Error(
        `"${text}" has more than ${SCALE} decimal places; quantities are recorded to the gram`,
      );
    }
  }

  const padded = (fraction + "000").slice(0, SCALE);
  const magnitude = BigInt(whole) * FACTOR + BigInt(padded);
  return negative ? -magnitude : magnitude;
}

/** Only safe for values that originate as JS numbers (UI input), never from the DB. */
function formatFromNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`${value} is not a finite quantity`);
  return value.toFixed(SCALE);
}

/** Renders back to the string form Postgres `numeric` expects. */
export function formatDecimal(value: Decimal): string {
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const whole = magnitude / FACTOR;
  const fraction = (magnitude % FACTOR).toString().padStart(SCALE, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function addAll(values: Decimal[]): Decimal {
  return values.reduce((acc, v) => acc + v, 0n);
}

export function abs(value: Decimal): Decimal {
  return value < 0n ? -value : value;
}

export const ZERO: Decimal = 0n;

/** For display only — never feed the result back into arithmetic. */
export function toNumber(value: Decimal): number {
  return Number(value) / Number(FACTOR);
}
