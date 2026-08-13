"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, TriangleAlert, Truck } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dispatchShipmentAction, receiveShipmentAction } from "../actions";
import { formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

/** `datetime-local` wants local wall-clock, not an ISO instant. */
function localNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function DispatchPanel({
  shipmentId,
  transportDocumentReference,
  vehicleReference,
}: {
  shipmentId: string;
  transportDocumentReference: string | null;
  vehicleReference: string | null;
}) {
  const router = useRouter();
  const [dispatchDate, setDispatchDate] = useState(localNow);
  const [document, setDocument] = useState(transportDocumentReference ?? "");
  const [vehicle, setVehicle] = useState(vehicleReference ?? "");
  const [saving, setSaving] = useState(false);

  async function dispatch() {
    setSaving(true);
    const result = await dispatchShipmentAction(shipmentId, {
      dispatchDate: new Date(dispatchDate).toISOString(),
      transportDocumentReference: document || undefined,
      vehicleReference: vehicle || undefined,
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Not dispatched", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: "These containers can no longer be drawn on at origin.",
    });
    router.refresh();
  }

  return (
    <Panel title="Dispatch" bodyClassName="p-5">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="dispatch-date" className="text-[12px]">
            Dispatch date and time
          </Label>
          <Input
            id="dispatch-date"
            type="datetime-local"
            value={dispatchDate}
            onChange={(e) => setDispatchDate(e.target.value)}
            className="h-9 text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="doc" className="text-[12px]">
            Transport document reference
          </Label>
          <Input
            id="doc"
            value={document}
            onChange={(e) => setDocument(e.target.value)}
            className="h-9 font-mono text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vehicle-ref" className="text-[12px]">
            Vehicle reference
          </Label>
          <Input
            id="vehicle-ref"
            value={vehicle}
            onChange={(e) => setVehicle(e.target.value)}
            className="h-9 font-mono text-[13px]"
          />
        </div>
      </div>

      <Button
        className="mt-4 h-10 w-full gap-1.5 text-[13px]"
        disabled={saving || !document.trim()}
        onClick={dispatch}
      >
        {saving ? (
          <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
        ) : (
          <Truck className="size-4" strokeWidth={1.5} />
        )}
        Dispatch load
      </Button>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Dispatch moves custody, not mass. No balance changes — but these containers
        become unavailable at origin until the load is received.
      </p>
    </Panel>
  );
}

export type ReceiveLine = {
  containerId: string;
  code: string;
  dispatchNet: number;
};

/**
 * Weigh-in at the destruction facility.
 *
 * Every container must be weighed: a partial weigh-in would produce a total that looks
 * like a reconciled shipment which happens to be short.
 */
export function ReceivePanel({
  shipmentId,
  lines,
  tolerancePercent,
}: {
  shipmentId: string;
  lines: ReceiveLine[];
  tolerancePercent: number;
}) {
  const router = useRouter();
  const [receiptDate, setReceiptDate] = useState(localNow);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [resolution, setResolution] = useState<"record_loss" | "raise_exception" | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const dispatched = lines.reduce((sum, l) => sum + l.dispatchNet, 0);
  const allWeighed = lines.every((l) => weights[l.containerId]?.trim());
  const received = lines.reduce(
    (sum, l) => sum + (parseFloat(weights[l.containerId] ?? "") || 0),
    0,
  );

  const variance = Math.round((dispatched - received) * 1000) / 1000;
  const tolerance = Math.round(dispatched * (tolerancePercent / 100) * 1000) / 1000;
  const withinTolerance = Math.abs(variance) <= tolerance;

  const needsResolution = allWeighed && !withinTolerance;
  const canSave = allWeighed && (withinTolerance || resolution !== null) && !saving;

  async function receive() {
    setSaving(true);
    const result = await receiveShipmentAction({
      shipmentId,
      receiptDate: new Date(receiptDate).toISOString(),
      lines: lines.map((l) => ({
        containerId: l.containerId,
        receivedNetWeight: weights[l.containerId],
      })),
      resolution: withinTolerance ? null : resolution,
      lossReason: reason || undefined,
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Not received", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: result.exceptionReference
        ? `${result.variance} kg unaccounted — exception ${result.exceptionReference} raised.`
        : "Weights recorded and reconciled.",
    });
    router.refresh();
  }

  return (
    <Panel title="Weigh in" bodyClassName="p-4">
      <div className="space-y-1.5">
        <Label htmlFor="receipt-date" className="text-[12px]">
          Receipt date and time
        </Label>
        <Input
          id="receipt-date"
          type="datetime-local"
          value={receiptDate}
          onChange={(e) => setReceiptDate(e.target.value)}
          className="h-9 text-[13px]"
        />
      </div>

      <ul className="mt-4 space-y-2">
        {lines.map((line) => {
          const value = parseFloat(weights[line.containerId] ?? "");
          const delta = Number.isFinite(value) ? line.dispatchNet - value : null;

          return (
            <li
              key={line.containerId}
              className="flex items-center gap-3 rounded-lg border bg-background p-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[13px] font-medium">
                  {line.code}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Dispatched {formatKg(line.dispatchNet)} kg
                  {delta != null && delta !== 0
                    ? ` · ${delta > 0 ? "−" : "+"}${formatKg(Math.abs(delta))} kg`
                    : ""}
                </span>
              </span>
              <div className="relative w-28 shrink-0">
                <Input
                  inputMode="decimal"
                  placeholder="0.000"
                  value={weights[line.containerId] ?? ""}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      [line.containerId]: e.target.value,
                    }))
                  }
                  className="h-9 pr-7 text-right font-mono text-[13px] tabular-nums"
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                  kg
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 rounded-lg border bg-muted/40 p-4">
        <dl className="space-y-2">
          <Row label="Dispatched" value={dispatched} />
          <Row label="Received" value={allWeighed ? received : 0} />
        </dl>

        <div
          className={cn(
            "mt-3 flex items-center justify-between border-t pt-3",
            !allWeighed
              ? "text-muted-foreground"
              : withinTolerance
                ? "text-success"
                : "text-critical",
          )}
        >
          <span className="flex items-center gap-1.5 text-[13px] font-medium">
            {allWeighed ? (
              withinTolerance ? (
                <Check className="size-4" strokeWidth={2} />
              ) : (
                <TriangleAlert className="size-4" strokeWidth={1.75} />
              )
            ) : null}
            {!allWeighed ? "Variance" : withinTolerance ? "Reconciled" : "In-transit loss"}
          </span>
          <span className="font-mono text-[15px] font-medium tabular-nums">
            {formatKg(Math.abs(variance))}
            <span className="ml-1 text-[11px] font-normal opacity-70">kg</span>
          </span>
        </div>

        <p className="mt-2 text-[11px] text-muted-foreground">
          Tolerance is {tolerancePercent}% of the load — {formatKg(tolerance)} kg here.
          A percentage rather than a flat mass, because the same 0.3 kg means something
          different on a cylinder than on a tanker.
        </p>
      </div>

      {needsResolution ? (
        <div className="mt-4 rounded-lg border border-critical/30 bg-critical-muted p-3">
          <p className="text-[12px] leading-relaxed text-critical-foreground dark:text-critical">
            The load is {formatKg(Math.abs(variance))} kg lighter than dispatched.
            Re-weigh, or say how it should be accounted for.
          </p>
          <div className="mt-3 space-y-1.5">
            {(
              [
                ["record_loss", "Accept it as an in-transit loss"],
                ["raise_exception", "Raise an exception for investigation"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2.5 text-[12px]"
              >
                <input
                  type="radio"
                  name="shipment-resolution"
                  checked={resolution === value}
                  onChange={() => setResolution(value)}
                  className="size-3.5 accent-[var(--critical)]"
                />
                {label}
              </label>
            ))}
          </div>
          <Input
            placeholder="What happened? e.g. valve seep found on arrival"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-3 h-9 text-[13px]"
          />
        </div>
      ) : null}

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canSave}
        onClick={receive}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Recording receipt…
          </>
        ) : (
          "Confirm receipt"
        )}
      </Button>
    </Panel>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="font-mono text-[14px] tabular-nums">
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}
