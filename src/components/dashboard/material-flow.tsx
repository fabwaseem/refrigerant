import { ArrowDown } from "lucide-react";
import { Quantity } from "@/components/quantity";
import { formatKg } from "@/lib/format";
import type { FlowStage } from "@/lib/data";
import { cn } from "@/lib/utils";

/**
 * The physical material lifecycle (UI/UX Spec §4.3). Every figure is derived
 * from the movement ledger — see `materialFlow()`. Losses between stages are
 * shown rather than absorbed, because the gap between stages is precisely what
 * a verifier is looking for.
 */
export function MaterialFlow({ stages }: { stages: FlowStage[] }) {
  const max = Math.max(...stages.map((s) => s.quantity), 1);

  return (
    <ol className="space-y-0">
      {stages.map((stage, i) => {
        const last = i === stages.length - 1;
        return (
          <li key={stage.label}>
            <div className="flex items-start gap-4">
              {/* Rail */}
              <div className="flex flex-col items-center self-stretch pt-1.5">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full ring-4",
                    last
                      ? "bg-success ring-success/15"
                      : "bg-foreground/70 ring-foreground/8",
                  )}
                />
                {!last ? <span className="w-px flex-1 bg-border" /> : null}
              </div>

              <div className={cn("min-w-0 flex-1", last ? "pb-0" : "pb-6")}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="text-[13px] font-medium">{stage.label}</span>
                  <Quantity
                    value={stage.quantity}
                    className="font-mono text-[15px] tracking-tight"
                  />
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[12px] text-muted-foreground">
                    {stage.detail}
                  </span>
                  {stage.delta ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning-muted px-2 py-0.5 font-mono text-[10px] tabular-nums text-warning-foreground ring-1 ring-warning/25 ring-inset dark:text-warning">
                      <ArrowDown className="size-2.5" strokeWidth={2} />
                      {formatKg(Math.abs(stage.delta))} kg
                    </span>
                  ) : null}
                </div>

                <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      last ? "bg-success" : "bg-foreground/35",
                    )}
                    style={{ width: `${(stage.quantity / max) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
