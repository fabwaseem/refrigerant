import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";
import { formatKg } from "@/lib/format";

/**
 * The signature marketing visual: the physical lifecycle of refrigerant mass,
 * with the losses left visible. Showing the shrinkage rather than hiding it is
 * the entire product thesis — a platform that only ever displays flattering
 * numbers is not one a verifier can use.
 *
 * Figures mirror UI/UX Spec §4.3.
 */
type Stage = {
  label: string;
  mass: number;
  note: string;
  delta?: number;
  terminal?: boolean;
};

const STAGES: readonly Stage[] = [
  { label: "Recovered", mass: 12840, note: "302 recovery events" },
  { label: "Collected", mass: 12730, delta: -110, note: "Facility-weighed receipt" },
  { label: "Aggregated", mass: 11950, note: "Consolidated into 6 tanks" },
  { label: "Shipped", mass: 8410, note: "4 dispatches" },
  { label: "Received", mass: 8380, delta: -30, note: "Destruction facility intake" },
  { label: "Destroyed", mass: 6510, note: "Certificate on file", terminal: true },
] as const;

const MAX = STAGES[0].mass;

export function CustodyChain({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        // Double-bezel: outer tray…
        "rounded-[2rem] border border-white/10 bg-white/[0.03] p-1.5 backdrop-blur-sm",
        className,
      )}
    >
      {/* …inner machined plate */}
      <div className="rounded-[calc(2rem-0.375rem)] bg-black/40 p-6 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] sm:p-8">
        <div className="mb-7 flex items-baseline justify-between gap-4">
          <p className="text-[10px] font-medium tracking-[0.18em] text-white/40 uppercase">
            Material flow
          </p>
          <p className="font-mono text-[10px] tracking-[0.12em] text-white/30 uppercase">
            Jan–Jun 2026
          </p>
        </div>

        <ol className="relative">
          {/* Continuous rail behind the nodes */}
          <span
            aria-hidden
            className="absolute top-2 bottom-2 left-[5px] w-px bg-gradient-to-b from-white/25 via-white/12 to-white/5"
          />

          {STAGES.map((stage, i) => (
            <Reveal as="li" key={stage.label} delay={i * 90} className="relative">
              <div className="flex items-start gap-4 py-3.5">
                <span
                  aria-hidden
                  className={cn(
                    "relative z-10 mt-1.5 size-[11px] shrink-0 rounded-full border",
                    stage.terminal
                      ? "border-emerald-300/50 bg-emerald-300/90 shadow-[0_0_14px_rgba(110,231,183,0.55)]"
                      : "border-white/25 bg-[#0a0a0a]",
                  )}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="text-[13px] font-medium tracking-tight text-white/85">
                      {stage.label}
                    </span>
                    <span className="font-mono text-[15px] tracking-tight tabular-nums text-white">
                      {formatKg(stage.mass)}
                      <span className="ml-1 text-[11px] text-white/40">kg</span>
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-white/35">{stage.note}</span>
                    {stage.delta ? (
                      <span className="rounded-full bg-amber-400/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-300/90 ring-1 ring-amber-400/20 ring-inset">
                        −{formatKg(Math.abs(stage.delta))} kg unreconciled
                      </span>
                    ) : null}
                  </div>

                  {/* Proportional mass bar — the shrinkage made visual */}
                  <div className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        stage.terminal ? "bg-emerald-300/70" : "bg-white/30",
                      )}
                      style={{ width: `${(stage.mass / MAX) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </ol>

        <Reveal
          delay={STAGES.length * 90}
          className="mt-6 flex items-center justify-between gap-4 border-t border-white/8 pt-5"
        >
          <span className="text-[11px] text-white/40">
            Traceable to every contributing recovery
          </span>
          <span className="font-mono text-[10px] tracking-[0.12em] text-emerald-300/80 uppercase">
            ✓ Reconciled
          </span>
        </Reveal>
      </div>
    </div>
  );
}
