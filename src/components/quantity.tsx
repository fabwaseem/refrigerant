import { cn } from "@/lib/utils";
import { formatDelta, formatKg } from "@/lib/format";

/**
 * A refrigerant mass. Unit always travels with the number (spec §2.1),
 * digits are always tabular so columns of quantities align optically.
 */
export function Quantity({
  value,
  unit = "kg",
  precise = false,
  className,
  unitClassName,
}: {
  value: number;
  unit?: string;
  precise?: boolean;
  className?: string;
  unitClassName?: string;
}) {
  return (
    <span className={cn("tabular-nums whitespace-nowrap", className)}>
      {formatKg(value, precise)}
      <span
        className={cn(
          "ml-1 text-[0.8em] font-normal text-muted-foreground",
          unitClassName,
        )}
      >
        {unit}
      </span>
    </span>
  );
}

/**
 * A signed variance. Colour carries meaning here: any non-zero variance in a
 * mass-balance context is at minimum informational, so it is never rendered
 * in plain body colour.
 */
export function Variance({
  value,
  unit = "kg",
  precise = false,
  /** Above this absolute value the variance reads as critical rather than warning. */
  threshold = 0,
  className,
}: {
  value: number;
  unit?: string;
  precise?: boolean;
  threshold?: number;
  className?: string;
}) {
  const magnitude = Math.abs(value);
  const tone =
    magnitude === 0
      ? "text-success"
      : magnitude > threshold
        ? "text-critical"
        : "text-warning";

  return (
    <span
      className={cn("tabular-nums whitespace-nowrap font-medium", tone, className)}
    >
      {formatDelta(value, precise)}
      <span className="ml-1 text-[0.8em] font-normal opacity-70">{unit}</span>
    </span>
  );
}
