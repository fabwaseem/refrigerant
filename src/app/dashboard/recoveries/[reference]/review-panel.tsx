"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  acceptRecoveryAction,
  rejectRecoveryAction,
  submitRecoveryAction,
} from "../actions";

/**
 * Review controls.
 *
 * Every button here calls a server action that re-checks the permission — the panel is
 * only rendered when the role holds it, but that is a courtesy to the operator, not the
 * access control (plan §18).
 */
export function ReviewPanel({
  recoveryId,
  status,
  canReview,
  canSubmit,
}: {
  recoveryId: string;
  status: string;
  canReview: boolean;
  canSubmit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const awaitingReview = status === "submitted" || status === "under_review";
  const submittable = status === "draft" || status === "rejected";

  function run(action: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(result.message ?? "Done");
        setRejecting(false);
        setReason("");
        router.refresh();
      } else {
        // Surfaces the real server-side reason — "missing required evidence:
        // nameplate photograph" is actionable, "something went wrong" is not.
        toast.error(result.error ?? "That did not work");
      }
    });
  }

  if (!submittable && !awaitingReview) return null;

  return (
    <Panel title="Review" bodyClassName="p-5">
      {submittable && canSubmit ? (
        <>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Submitting locks this record for review. Required evidence and the
            technician declaration must be in place first.
          </p>
          <Button
            className="mt-4 h-10 w-full gap-2 text-[13px]"
            disabled={pending}
            onClick={() => run(() => submitRecoveryAction(recoveryId))}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Send className="size-3.5" strokeWidth={1.5} />
            )}
            Submit for review
          </Button>
        </>
      ) : null}

      {awaitingReview && canReview ? (
        rejecting ? (
          <>
            <Label htmlFor="reason" className="text-[12px]">
              Reason for return{" "}
              <span className="text-muted-foreground">
                (required — the technician has to act on it)
              </span>
            </Label>
            <Textarea
              id="reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nameplate photograph is illegible; please recapture at the site."
              className="mt-2 text-[13px]"
            />
            <div className="mt-3 flex gap-2">
              <Button
                variant="outline"
                className="h-10 flex-1 text-[13px]"
                disabled={pending}
                onClick={() => setRejecting(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-10 flex-1 text-[13px]"
                disabled={pending || reason.trim().length < 10}
                onClick={() => run(() => rejectRecoveryAction(recoveryId, reason))}
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                ) : null}
                Return to technician
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Accepting posts this quantity into the destination container. The ledger
              entry and the status change commit together and cannot be edited
              afterwards.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Button
                className="h-10 w-full gap-2 text-[13px]"
                disabled={pending}
                onClick={() => run(() => acceptRecoveryAction(recoveryId))}
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Check className="size-3.5" strokeWidth={2} />
                )}
                Accept and post to ledger
              </Button>
              <Button
                variant="outline"
                className="h-10 w-full gap-2 text-[13px]"
                disabled={pending}
                onClick={() => setRejecting(true)}
              >
                <X className="size-3.5" strokeWidth={1.75} />
                Return to technician
              </Button>
            </div>
          </>
        )
      ) : null}

      {awaitingReview && !canReview ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Awaiting review by a project manager. You cannot review your own submissions.
        </p>
      ) : null}
    </Panel>
  );
}
