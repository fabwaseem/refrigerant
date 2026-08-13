"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  acceptAnalysisAction,
  advanceSampleAction,
  rejectAnalysisAction,
} from "../actions";
import type { CustodyState } from "@/server/sampling";

const NEXT_STEP: Record<string, { to: CustodyState; label: string }> = {
  created: { to: "collected", label: "Mark collected" },
  collected: { to: "in_transit", label: "Dispatch to laboratory" },
  in_transit: { to: "at_lab", label: "Confirm arrival at laboratory" },
};

/**
 * One button, showing only the single next custody step.
 *
 * Offering the whole chain at once would let an operator skip "in transit" and erase
 * the record that the sample was ever in someone's hands — which is the part of the
 * chain of custody a verifier actually cares about.
 */
export function CustodyAction({
  sampleId,
  status,
  canAct,
}: {
  sampleId: string;
  status: string;
  canAct: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const step = NEXT_STEP[status];
  if (!step || !canAct) return null;

  return (
    <Button
      variant="outline"
      className="h-9 gap-1.5 text-[13px]"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await advanceSampleAction(sampleId, step.to);
          if (!result.ok) {
            toast.error("Custody not updated", { description: result.error });
            return;
          }
          toast.success(result.message);
          router.refresh();
        })
      }
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" strokeWidth={1.5} />
      ) : (
        <ArrowRight className="size-3.5" strokeWidth={1.5} />
      )}
      {step.label}
    </Button>
  );
}

/**
 * QA decision on a submitted result. Rejection needs a reason the laboratory can act
 * on, so the field is required rather than optional.
 */
export function AnalysisDecision({
  analysisId,
  canAct,
}: {
  analysisId: string;
  canAct: boolean;
}) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  if (!canAct) {
    return (
      <p className="text-[12px] text-muted-foreground">
        This result is awaiting review by a project manager.
      </p>
    );
  }

  if (rejecting) {
    return (
      <div className="space-y-3">
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What is wrong with this result, and what should the laboratory do about it?"
          className="min-h-20 text-[13px]"
        />
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-9 flex-1 text-[13px]"
            disabled={pending}
            onClick={() => {
              setRejecting(false);
              setReason("");
            }}
          >
            Cancel
          </Button>
          <Button
            className="h-9 flex-1 text-[13px]"
            disabled={pending || reason.trim().length < 10}
            onClick={() =>
              start(async () => {
                const result = await rejectAnalysisAction(analysisId, reason);
                if (!result.ok) {
                  toast.error("Not rejected", { description: result.error });
                  return;
                }
                toast.success(result.message);
                setRejecting(false);
                setReason("");
                router.refresh();
              })
            }
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            ) : null}
            Return to laboratory
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        className="h-9 flex-1 gap-1.5 text-[13px]"
        onClick={() => setRejecting(true)}
      >
        <X className="size-3.5" strokeWidth={1.75} />
        Reject
      </Button>
      <Button
        className="h-9 flex-1 gap-1.5 text-[13px]"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await acceptAnalysisAction(analysisId);
            if (!result.ok) {
              toast.error("Not accepted", { description: result.error });
              return;
            }
            toast.success(result.message);
            router.refresh();
          })
        }
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
        ) : (
          <Check className="size-3.5" strokeWidth={2} />
        )}
        Accept result
      </Button>
    </div>
  );
}
