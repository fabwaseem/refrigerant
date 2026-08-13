"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Lock, LockOpen, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  lockPeriodAction,
  submitPeriodAction,
  unlockPeriodAction,
} from "./actions";

/**
 * Period transitions.
 *
 * A refused lock shows the blocking checks by name rather than a bare "cannot lock".
 * A refusal nobody can act on is a refusal people work around.
 */
export function PeriodActions({
  periodId,
  status,
  canLock,
  canUnlock,
}: {
  periodId: string;
  status: string;
  canLock: boolean;
  canUnlock: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [blockers, setBlockers] = useState<string[]>([]);
  const [unlocking, setUnlocking] = useState(false);
  const [reason, setReason] = useState("");

  if (status === "locked") {
    if (!canUnlock) {
      return (
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Lock className="size-3.5" strokeWidth={1.5} />
          Locked. Reopening is an administrator action.
        </p>
      );
    }

    if (unlocking) {
      return (
        <div className="w-full space-y-2">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this period being reopened? Its figures may already have been reported."
            className="min-h-20 text-[13px]"
          />
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 flex-1 text-[12px]"
              onClick={() => {
                setUnlocking(false);
                setReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 flex-1 text-[12px]"
              disabled={pending || reason.trim().length < 10}
              onClick={() =>
                start(async () => {
                  const result = await unlockPeriodAction(periodId, reason);
                  if (!result.ok) {
                    toast.error("Not reopened", { description: result.error });
                    return;
                  }
                  toast.success(result.message);
                  setUnlocking(false);
                  setReason("");
                  router.refresh();
                })
              }
            >
              Reopen period
            </Button>
          </div>
        </div>
      );
    }

    return (
      <Button
        variant="outline"
        size="sm"
        className="h-8 gap-1.5 text-[12px]"
        onClick={() => setUnlocking(true)}
      >
        <LockOpen className="size-3.5" strokeWidth={1.5} />
        Reopen
      </Button>
    );
  }

  if (!canLock) return null;

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap gap-2">
        {status === "open" ? (
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-[12px]"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await submitPeriodAction(periodId);
                if (!result.ok) {
                  toast.error("Not submitted", { description: result.error });
                  return;
                }
                toast.success(result.message);
                router.refresh();
              })
            }
          >
            <ArrowRight className="size-3.5" strokeWidth={1.5} />
            Move into review
          </Button>
        ) : null}

        <Button
          size="sm"
          className="h-8 gap-1.5 text-[12px]"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setBlockers([]);
              const result = await lockPeriodAction(periodId);
              if (!result.ok) {
                setBlockers(result.blockers ?? []);
                toast.error("Period not locked", { description: result.error });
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
            <Lock className="size-3.5" strokeWidth={1.5} />
          )}
          Lock period
        </Button>
      </div>

      {blockers.length > 0 ? (
        <ul className="space-y-1 rounded-lg border border-critical/30 bg-critical-muted p-3">
          {blockers.map((blocker) => (
            <li
              key={blocker}
              className="flex items-start gap-2 text-[12px] text-critical-foreground dark:text-critical"
            >
              <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
              {blocker}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
