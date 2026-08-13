"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Lock, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  approveDestructionAction,
  lockDestructionAction,
  recordDestroyedAction,
} from "../actions";
import { formatKg } from "@/lib/format";

/**
 * Certificate entry.
 *
 * The destroyed quantity is typed from the certificate rather than derived from the
 * facility's DRE — a destruction efficiency describes what the technology achieves,
 * and computing the answer from it would mean the certificate could never disagree
 * with the model.
 */
export function CertificatePanel({
  destructionId,
  eligible,
  destroyed,
  certificateReference,
  residual,
}: {
  destructionId: string;
  eligible: number;
  destroyed: number;
  certificateReference: string | null;
  residual: number;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(destroyed > 0 ? String(destroyed) : "");
  const [certificate, setCertificate] = useState(certificateReference ?? "");
  const [residualValue, setResidual] = useState(residual > 0 ? String(residual) : "");
  const [saving, setSaving] = useState(false);

  const value = parseFloat(quantity) || 0;
  const exceedsEligible = value > eligible;
  const canSave = value > 0 && certificate.trim().length > 0 && !exceedsEligible && !saving;

  async function save() {
    setSaving(true);
    const result = await recordDestroyedAction(destructionId, {
      destroyedQuantity: quantity,
      certificateReference: certificate,
      residualQuantity: residualValue || undefined,
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Not recorded", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: "Attach the certificate as evidence, then approve.",
    });
    router.refresh();
  }

  return (
    <Panel title="Certificate" bodyClassName="p-5">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="certificate" className="text-[12px]">
            Certificate reference
          </Label>
          <Input
            id="certificate"
            value={certificate}
            onChange={(e) => setCertificate(e.target.value)}
            className="h-9 font-mono text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="destroyed" className="text-[12px]">
            Destroyed per certificate
          </Label>
          <div className="relative">
            <Input
              id="destroyed"
              inputMode="decimal"
              placeholder="0.000"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={exceedsEligible}
              className="h-9 pr-8 text-right font-mono text-[13px] tabular-nums"
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
              kg
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuantity(String(eligible))}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Use the full eligible mass — {formatKg(eligible)} kg
          </button>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="residual" className="text-[12px]">
            Residual
          </Label>
          <div className="relative">
            <Input
              id="residual"
              inputMode="decimal"
              placeholder="0.000"
              value={residualValue}
              onChange={(e) => setResidual(e.target.value)}
              className="h-9 pr-8 text-right font-mono text-[13px] tabular-nums"
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
              kg
            </span>
          </div>
        </div>
      </div>

      {exceedsEligible ? (
        <p className="mt-3 flex items-start gap-2 text-[12px] text-critical">
          <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
          Only {formatKg(eligible)} kg of the feed was eligible under the accepted
          analysis. More than that cannot be claimed as destroyed.
        </p>
      ) : null}

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canSave}
        onClick={save}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Recording…
          </>
        ) : (
          "Record certificate figures"
        )}
      </Button>
    </Panel>
  );
}

export function ApprovalPanel({
  destructionId,
  status,
  canApprove,
  canLock,
  blockers,
}: {
  destructionId: string;
  status: string;
  canApprove: boolean;
  canLock: boolean;
  blockers: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (status === "locked") {
    return (
      <Panel title="Locked" bodyClassName="p-5">
        <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
          <Lock className="mt-px size-4 shrink-0" strokeWidth={1.5} />
          This event is locked. The database itself now refuses any edit to it — not the
          application, the database. A correction would be a new event.
        </p>
      </Panel>
    );
  }

  if (status === "approved") {
    return (
      <Panel title="Lock" bodyClassName="p-5">
        <p className="mb-4 text-[12px] leading-relaxed text-muted-foreground">
          Locking makes this record permanently immutable, enforced by a database
          trigger rather than by application code. Do it once the reporting period is
          settled.
        </p>
        <Button
          className="h-10 w-full gap-1.5 text-[13px]"
          disabled={!canLock || pending}
          onClick={() =>
            start(async () => {
              const result = await lockDestructionAction(destructionId);
              if (!result.ok) {
                toast.error("Not locked", { description: result.error });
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
            <Lock className="size-4" strokeWidth={1.5} />
          )}
          Lock this event
        </Button>
      </Panel>
    );
  }

  return (
    <Panel title="Approval" bodyClassName="p-5">
      <ul className="space-y-2">
        {blockers.length === 0 ? (
          <li className="flex items-start gap-2 text-[12px] text-success">
            <Check className="mt-px size-3.5 shrink-0" strokeWidth={2} />
            Every requirement is satisfied.
          </li>
        ) : (
          blockers.map((blocker) => (
            <li key={blocker} className="flex items-start gap-2 text-[12px] text-warning">
              <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
              {blocker}
            </li>
          ))
        )}
      </ul>

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canApprove || blockers.length > 0 || pending}
        onClick={() =>
          start(async () => {
            const result = await approveDestructionAction(destructionId);
            if (!result.ok) {
              toast.error("Not approved", { description: result.error });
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
          <Check className="size-4" strokeWidth={2} />
        )}
        Approve destruction
      </Button>

      {!canApprove ? (
        <p className="mt-3 text-[11px] text-muted-foreground">
          Approval is reserved to project managers and administrators — the facility
          that performed the destruction cannot approve its own batch.
        </p>
      ) : null}
    </Panel>
  );
}
