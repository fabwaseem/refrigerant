"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { assignExceptionAction, resolveExceptionAction } from "../actions";
import type { ResolutionType } from "@/server/exceptions";

/**
 * The four resolution types (workflow W9). Each says something different about what
 * happened, and the difference is what a verifier reads — so they are spelled out
 * rather than collapsed into "resolved".
 */
const RESOLUTIONS: { value: ResolutionType; label: string; detail: string }[] = [
  {
    value: "corrected_source_record",
    label: "Corrected the source record",
    detail: "A figure was wrong and has been fixed by a compensating entry.",
  },
  {
    value: "approved_loss",
    label: "Approved as a loss",
    detail: "The material genuinely left the system and is accounted for as a loss.",
  },
  {
    value: "accepted_with_justification",
    label: "Accepted with justification",
    detail: "The discrepancy stands, and the reason below is the justification.",
  },
  {
    value: "voided_transaction",
    label: "Voided the transaction",
    detail: "The underlying event should not have been posted and has been reversed.",
  },
];

export function ResolutionPanel({
  exceptionId,
  canResolve,
  restrictedToJustification,
}: {
  exceptionId: string;
  canResolve: boolean;
  /** Facility and laboratory users may only accept with justification. */
  restrictedToJustification: boolean;
}) {
  const router = useRouter();
  const [type, setType] = useState<ResolutionType | "">(
    restrictedToJustification ? "accepted_with_justification" : "",
  );
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (!canResolve) {
    return (
      <Panel title="Resolution" bodyClassName="p-5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          This exception is open. Resolving it requires the{" "}
          <code className="font-mono text-[12px]">exception.resolve</code> permission,
          which your role does not hold.
        </p>
      </Panel>
    );
  }

  const options = restrictedToJustification
    ? RESOLUTIONS.filter((r) => r.value === "accepted_with_justification")
    : RESOLUTIONS;

  const chosen = options.find((r) => r.value === type);
  const canSubmit = Boolean(type) && note.trim().length >= 10 && !pending;

  return (
    <Panel title="Resolve" bodyClassName="p-5">
      <div className="space-y-3">
        <Select
          value={type || undefined}
          onValueChange={(v: string | null) => setType((v ?? "") as ResolutionType | "")}
        >
          <SelectTrigger className="h-9 w-full text-[13px]">
            <SelectValue placeholder="How was this resolved?" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {chosen ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {chosen.detail}
          </p>
        ) : null}

        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What happened, and why is this the right outcome? A verifier will read this."
          className="min-h-24 text-[13px]"
        />
        {note.trim().length > 0 && note.trim().length < 10 ? (
          <p className="text-[11px] text-muted-foreground">
            A little more detail — this is the permanent record of the decision.
          </p>
        ) : null}
      </div>

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canSubmit}
        onClick={() =>
          start(async () => {
            const result = await resolveExceptionAction(exceptionId, {
              resolutionType: type as ResolutionType,
              note,
            });
            if (!result.ok) {
              toast.error("Not resolved", { description: result.error });
              return;
            }
            toast.success(result.message);
            setNote("");
            router.refresh();
          })
        }
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Resolving…
          </>
        ) : (
          "Resolve exception"
        )}
      </Button>

      {restrictedToJustification ? (
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Your role may close an exception as accepted with justification. Correcting a
          source record or voiding a transaction is a project-manager decision.
        </p>
      ) : null}
    </Panel>
  );
}

export function AssignmentPanel({
  exceptionId,
  assignedTo,
  users,
  canAssign,
}: {
  exceptionId: string;
  assignedTo: string | null;
  users: { id: string; name: string; role: string }[];
  canAssign: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (!canAssign) return null;

  return (
    <Panel title="Assignment" bodyClassName="p-5">
      <Select
        value={assignedTo ?? undefined}
        onValueChange={(v: string | null) =>
          start(async () => {
            const result = await assignExceptionAction(exceptionId, v);
            if (!result.ok) {
              toast.error("Not assigned", { description: result.error });
              return;
            }
            toast.success(result.message);
            router.refresh();
          })
        }
      >
        <SelectTrigger className="h-9 w-full text-[13px]" disabled={pending}>
          <SelectValue placeholder="Unassigned" />
        </SelectTrigger>
        <SelectContent>
          {users.map((user) => (
            <SelectItem key={user.id} value={user.id}>
              {user.name}
              <span className="ml-2 text-muted-foreground">
                {user.role.replace(/_/g, " ")}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Assigning moves it onto someone&rsquo;s desk. It does not close it, and it does
        not stop it blocking a period lock.
      </p>
    </Panel>
  );
}
