import { cn } from "@/lib/utils";

/**
 * Single source of truth for operational status vocabulary.
 *
 * UI/UX Spec §26: "Do not invent different terminology for the same operational
 * state across different modules." Every status string used anywhere in the
 * product must be registered here, which makes that rule mechanically
 * enforceable rather than a matter of discipline.
 */
export type StatusTone = "success" | "neutral" | "warning" | "critical";

const STATUS_TONES: Record<string, StatusTone> = {
  // Success — the material or record is in a settled, verified state
  Accepted: "success",
  Reconciled: "success",
  Verified: "success",
  Destroyed: "success",
  Active: "success",
  Analysed: "success",
  Approved: "success",
  Complete: "success",
  Received: "success",
  Resolved: "success",

  // Neutral — in flight, nothing wrong, nothing settled
  Draft: "neutral",
  "In Progress": "neutral",
  "In Transit": "neutral",
  "At Lab": "neutral",
  Open: "neutral",
  Created: "neutral",
  Collected: "neutral",
  Submitted: "neutral",
  Stored: "neutral",
  Empty: "neutral",
  "In Use": "neutral",
  Closed: "neutral",
  Locked: "neutral",
  Sampled: "neutral",
  Dispatched: "neutral",
  Assigned: "neutral",

  // Warning — needs a human, but not yet a failure
  Review: "warning",
  "Under Review": "warning",
  "Missing Evidence": "warning",
  Pending: "warning",
  Incomplete: "warning",
  Suspended: "warning",
  "Awaiting Certificate": "warning",

  // Critical — reconciliation or compliance is broken
  Exception: "critical",
  Rejected: "critical",
  Unreconciled: "critical",
  Blocked: "critical",
  Voided: "critical",
  Damaged: "critical",
  Expired: "critical",
  Overdue: "critical",
};

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status] ?? "neutral";
}

const TONE_CLASS: Record<StatusTone, string> = {
  success:
    "bg-success-muted text-success-foreground ring-success/25 dark:text-success",
  neutral:
    "bg-surface-2 text-muted-foreground ring-[var(--hairline-strong)]",
  warning:
    "bg-warning-muted text-warning-foreground ring-warning/30 dark:text-warning",
  critical:
    "bg-critical-muted text-critical-foreground ring-critical/30 dark:text-critical",
};

const DOT_CLASS: Record<StatusTone, string> = {
  success: "bg-success",
  neutral: "bg-muted-foreground/50",
  warning: "bg-warning",
  critical: "bg-critical",
};

export function StatusBadge({
  status,
  tone,
  dot = true,
  className,
}: {
  status: string;
  /** Override the registry — only for statuses that are genuinely contextual. */
  tone?: StatusTone;
  dot?: boolean;
  className?: string;
}) {
  const resolved = tone ?? statusTone(status);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full py-[3px] pr-2.5 text-[11px] leading-none font-medium whitespace-nowrap ring-1 ring-inset",
        dot ? "pl-2" : "pl-2.5",
        TONE_CLASS[resolved],
        className,
      )}
    >
      {dot ? (
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full ring-2",
            DOT_CLASS[resolved],
            resolved === "success" && "ring-success/20",
            resolved === "warning" && "ring-warning/20",
            resolved === "critical" && "ring-critical/20",
            resolved === "neutral" && "ring-transparent",
          )}
        />
      ) : null}
      {status}
    </span>
  );
}

/** Severity chip for the exception queue. */
export function SeverityBadge({
  severity,
  className,
}: {
  severity: "High" | "Medium" | "Low";
  className?: string;
}) {
  const tone: StatusTone =
    severity === "High" ? "critical" : severity === "Medium" ? "warning" : "neutral";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.12em] uppercase ring-1 ring-inset",
        TONE_CLASS[tone],
        className,
      )}
    >
      {severity}
    </span>
  );
}
