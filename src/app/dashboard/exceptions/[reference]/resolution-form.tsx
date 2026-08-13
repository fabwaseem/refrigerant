"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

/** Resolution options per UI/UX Spec §22.1. */
const OPTIONS = [
  {
    value: "correct",
    label: "Correct the source record",
    detail: "Amend the underlying record. The original value is retained in the audit trail.",
  },
  {
    value: "approved-loss",
    label: "Record as approved loss",
    detail: "Accept the quantity as a genuine physical loss and post it to the ledger.",
  },
  {
    value: "accepted",
    label: "Accept with justification",
    detail: "Leave the records unchanged and document why the discrepancy is acceptable.",
  },
  {
    value: "void",
    label: "Void the transaction",
    detail: "Reverse the offending transaction with a controlled compensating entry.",
  },
] as const;

export function ResolutionForm({ reference }: { reference: string }) {
  const router = useRouter();
  const [choice, setChoice] = useState<string>("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const canResolve = choice !== "" && reason.trim().length >= 10;

  async function resolve() {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 800));
    toast.success(`${reference} resolved`, {
      description: "Resolution and reason recorded in the audit trail.",
    });
    router.push("/dashboard/exceptions");
  }

  return (
    <Panel title="Resolve" bodyClassName="p-5">
      <div className="space-y-2">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background p-3 transition-colors duration-200 hover:bg-accent/50 has-checked:border-foreground/30 has-checked:bg-accent/60"
          >
            <input
              type="radio"
              name="resolution"
              value={option.value}
              checked={choice === option.value}
              onChange={() => setChoice(option.value)}
              className="mt-0.5 size-3.5 accent-[var(--primary)]"
            />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">{option.label}</span>
              <span className="mt-0.5 block text-[12px] text-muted-foreground">
                {option.detail}
              </span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4 space-y-2">
        <Label htmlFor="reason" className="text-[12px]">
          Reason <span className="text-muted-foreground">(required, recorded permanently)</span>
        </Label>
        <Textarea
          id="reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Explain what was established and why this resolution is appropriate…"
          className="text-[13px]"
        />
        {reason.length > 0 && reason.trim().length < 10 ? (
          <p className="text-[11px] text-warning">
            Give a substantive reason — a verifier will read this.
          </p>
        ) : null}
      </div>

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canResolve || saving}
        onClick={resolve}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Recording resolution…
          </>
        ) : (
          "Resolve exception"
        )}
      </Button>
    </Panel>
  );
}
