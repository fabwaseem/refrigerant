"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, ScanLine, TriangleAlert, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel, Field, FieldGrid } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { postTransferAction } from "../actions";
import { formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ContainerOption = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
  capacity: number;
  location: string;
};

type SourceLine = { containerId: string; amount: string };

/**
 * The two ways an over-tolerance difference may be accounted for. Correcting the
 * weights is the third option the operator has, but it is not a posting outcome —
 * it means editing the numbers above and trying again, so it is not modelled here.
 */
type Resolution = "record_loss" | "raise_exception" | null;

export function TransferBuilder({
  projectId,
  containers,
  transferTolerance,
}: {
  projectId: string;
  containers: ContainerOption[];
  transferTolerance: number;
}) {
  const router = useRouter();
  const [sources, setSources] = useState<SourceLine[]>([
    { containerId: "", amount: "" },
  ]);
  const [destinationId, setDestinationId] = useState("");
  const [destinationReceived, setDestinationReceived] = useState("");
  const [lossReason, setLossReason] = useState("");
  const [resolution, setResolution] = useState<Resolution>(null);
  const [posting, setPosting] = useState(false);

  const byId = useMemo(
    () => new Map(containers.map((c) => [c.id, c])),
    [containers],
  );

  const destination = destinationId ? byId.get(destinationId) : undefined;

  const sourceTotal = sources.reduce((a, s) => a + (parseFloat(s.amount) || 0), 0);
  const received = parseFloat(destinationReceived) || 0;
  /* There is no separate "recorded loss" field: the gap between what the sources
     released and what the destination scale read IS the loss. Asking for it twice
     would let the two disagree, and then neither number means anything. */
  const variance = round1(sourceTotal - received);
  const withinTolerance = Math.abs(variance) <= transferTolerance;

  /* ---------------- Validation (mirrors the server rules, plan §8.6) -------- */
  const errors: string[] = [];

  for (const line of sources) {
    const container = byId.get(line.containerId);
    if (!container) continue;
    const amount = parseFloat(line.amount) || 0;
    if (amount > container.balance) {
      errors.push(
        `${container.code} holds ${formatKg(container.balance)} kg — cannot transfer ${formatKg(amount)} kg.`,
      );
    }
    if (line.containerId === destinationId) {
      errors.push(`${container.code} cannot be both source and destination.`);
    }
  }

  const usedSources = sources.filter((s) => s.containerId);
  const duplicateSource =
    new Set(usedSources.map((s) => s.containerId)).size !== usedSources.length;
  if (duplicateSource) errors.push("The same container is listed as a source twice.");

  if (destination && received > 0) {
    const headroom = round1(destination.capacity - destination.balance);
    if (received > headroom) {
      errors.push(
        `${destination.code} has ${formatKg(headroom)} kg of headroom — cannot receive ${formatKg(received)} kg.`,
      );
    }
  }

  /* Mass cannot be created. The server refuses this too; catching it here saves a
     round trip and says so next to the field that is wrong. */
  if (received > 0 && sourceTotal > 0 && received > round1(sourceTotal)) {
    errors.push(
      `The destination cannot receive ${formatKg(received)} kg when only ${formatKg(sourceTotal)} kg left the sources.`,
    );
  }

  const hasSources = usedSources.length > 0 && sourceTotal > 0;
  const complete = hasSources && !!destinationId && received > 0;
  const needsResolution = complete && !withinTolerance;
  const canPost =
    complete && errors.length === 0 && (withinTolerance || resolution !== null);

  async function post() {
    setPosting(true);

    const result = await postTransferAction({
      projectId,
      sources: usedSources.map((s) => ({
        containerId: s.containerId,
        quantity: s.amount,
      })),
      destinationContainerId: destinationId,
      receivedQuantity: destinationReceived,
      resolution: withinTolerance ? null : resolution,
      lossReason: lossReason.trim() || undefined,
    });

    if (!result.ok) {
      setPosting(false);
      toast.error("Transfer not posted", { description: result.error });
      return;
    }

    toast.success(`Transfer ${result.reference} posted`, {
      description: result.exceptionReference
        ? `${formatKg(Number(result.variance))} kg unaccounted — exception ${result.exceptionReference} raised for investigation.`
        : "Inventory, lineage and audit trail updated.",
    });
    router.push("/dashboard/movements");
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* ---------------- Sources ---------------- */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        <Panel
          title="Source containers"
          bodyClassName="p-4"
          action={
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 text-[12px]"
              onClick={() =>
                setSources((s) => [...s, { containerId: "", amount: "" }])
              }
            >
              <Plus className="size-3.5" strokeWidth={1.75} />
              Add source
            </Button>
          }
        >
          <div className="space-y-3">
            {sources.map((line, index) => {
              const container = byId.get(line.containerId);
              const amount = parseFloat(line.amount) || 0;
              const over = container ? amount > container.balance : false;

              return (
                <div key={index} className="rounded-lg border bg-background p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Select
                        value={line.containerId || undefined}
                        onValueChange={(v: string | null) =>
                          setSources((s) =>
                            s.map((l, i) =>
                              i === index ? { ...l, containerId: v ?? "" } : l,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="h-9 w-full text-[13px]">
                          <SelectValue placeholder="Scan or select a container" />
                        </SelectTrigger>
                        <SelectContent>
                          {containers
                            .filter((c) => c.balance > 0)
                            .map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                <span className="font-mono">{c.code}</span>
                                <span className="ml-2 text-muted-foreground">
                                  {formatKg(c.balance)} kg available
                                </span>
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>

                      {container ? (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          <span>{container.containerType}</span>
                          <span>{container.location}</span>
                          <span className="font-mono">
                            Available {formatKg(container.balance)} kg
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="w-28 shrink-0">
                      <div className="relative">
                        <Input
                          inputMode="decimal"
                          placeholder="0.0"
                          value={line.amount}
                          onChange={(e) =>
                            setSources((s) =>
                              s.map((l, i) =>
                                i === index ? { ...l, amount: e.target.value } : l,
                              ),
                            )
                          }
                          aria-invalid={over}
                          className="h-9 pr-8 text-right font-mono text-[13px] tabular-nums"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                          kg
                        </span>
                      </div>
                      {container ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSources((s) =>
                              s.map((l, i) =>
                                i === index
                                  ? { ...l, amount: String(container.balance) }
                                  : l,
                              ),
                            )
                          }
                          className="mt-1 w-full text-right text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                        >
                          Use all
                        </button>
                      ) : null}
                    </div>

                    {sources.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSources((s) => s.filter((_, i) => i !== index))
                        }
                        aria-label="Remove source"
                        className="mt-1.5 text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <X className="size-4" strokeWidth={1.5} />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* ---------------- Destination ---------------- */}
        <Panel title="Destination" bodyClassName="p-4">
          <div className="space-y-3">
            <Select
              value={destinationId || undefined}
              onValueChange={(v: string | null) => setDestinationId(v ?? "")}
            >
              <SelectTrigger className="h-9 w-full text-[13px]">
                <SelectValue placeholder="Scan or select the destination container" />
              </SelectTrigger>
              <SelectContent>
                {containers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="font-mono">{c.code}</span>
                    <span className="ml-2 text-muted-foreground">
                      {formatKg(c.balance)} / {c.capacity} kg
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {destination ? (
              <FieldGrid columns={3} className="rounded-lg border bg-background p-3">
                <Field label="Current" mono>
                  {formatKg(destination.balance)} kg
                </Field>
                <Field label="Capacity" mono>
                  {destination.capacity} kg
                </Field>
                <Field label="Headroom" mono>
                  {formatKg(destination.capacity - destination.balance)} kg
                </Field>
              </FieldGrid>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="received" className="text-[12px]">
                  Quantity received
                </Label>
                <div className="relative">
                  <Input
                    id="received"
                    inputMode="decimal"
                    placeholder="0.0"
                    value={destinationReceived}
                    onChange={(e) => setDestinationReceived(e.target.value)}
                    className="h-9 pr-8 text-right font-mono text-[13px] tabular-nums"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                    kg
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  What the destination scale read. Anything the sources released and
                  this did not receive is recorded as loss.
                </p>
              </div>

              {variance > 0 ? (
                <div className="space-y-1.5">
                  <Label htmlFor="loss-reason" className="text-[12px]">
                    Reason for the {formatKg(variance)} kg difference
                  </Label>
                  <Input
                    id="loss-reason"
                    placeholder="e.g. hose purge on disconnect"
                    value={lossReason}
                    onChange={(e) => setLossReason(e.target.value)}
                    className="h-9 text-[13px]"
                  />
                </div>
              ) : null}
            </div>

            {sourceTotal > 0 && !destinationReceived ? (
              <button
                type="button"
                onClick={() => setDestinationReceived(String(round1(sourceTotal)))}
                className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Assume no loss — receive {formatKg(sourceTotal)} kg
              </button>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* ---------------- Reconciliation ---------------- */}
      <div className="lg:col-span-5">
        <div className="sticky top-20 flex flex-col gap-4">
          <Panel title="Summary" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <Row label="Released by sources" value={sourceTotal} />
              <Row label="Received at destination" value={received} />
              <Row
                label="Recorded as loss"
                value={Math.max(variance, 0)}
                warn={variance > 0}
              />
            </dl>

            <div
              className={cn(
                "mt-4 flex items-center justify-between border-t pt-4",
                !complete
                  ? "text-muted-foreground"
                  : withinTolerance
                    ? "text-success"
                    : "text-critical",
              )}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {complete ? (
                  withinTolerance ? (
                    <Check className="size-4" strokeWidth={2} />
                  ) : (
                    <TriangleAlert className="size-4" strokeWidth={1.75} />
                  )
                ) : null}
                {!complete
                  ? "Variance"
                  : withinTolerance
                    ? "Reconciled"
                    : "Difference"}
              </span>
              <span className="font-mono text-[16px] font-medium tabular-nums">
                {formatKg(Math.abs(variance))}
                <span className="ml-1 text-[11px] font-normal opacity-70">kg</span>
              </span>
            </div>

            {needsResolution ? (
              <div className="mt-4 rounded-lg border border-critical/30 bg-critical-muted p-3">
                <p className="text-[12px] leading-relaxed text-critical-foreground dark:text-critical">
                  This exceeds the project tolerance of {transferTolerance} kg.
                  Correct the weights above, or say how it should be accounted for.
                </p>
                <div className="mt-3 space-y-1.5">
                  {(
                    [
                      ["record_loss", "Record it as an approved loss"],
                      ["raise_exception", "Raise an exception for investigation"],
                    ] as const
                  ).map(([value, label]) => (
                    <label
                      key={value}
                      className="flex cursor-pointer items-center gap-2.5 text-[12px]"
                    >
                      <input
                        type="radio"
                        name="resolution"
                        checked={resolution === value}
                        onChange={() => setResolution(value)}
                        className="size-3.5 accent-[var(--critical)]"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            {errors.length > 0 ? (
              <ul className="mt-4 space-y-1.5 border-t pt-4">
                {errors.map((error) => (
                  <li
                    key={error}
                    className="flex items-start gap-2 text-[12px] text-critical"
                  >
                    <TriangleAlert
                      className="mt-px size-3.5 shrink-0"
                      strokeWidth={1.75}
                    />
                    {error}
                  </li>
                ))}
              </ul>
            ) : null}

            <Button
              className="mt-5 h-10 w-full text-[13px]"
              disabled={!canPost || posting}
              onClick={post}
            >
              {posting ? (
                <>
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                  Posting transfer…
                </>
              ) : (
                "Post transfer"
              )}
            </Button>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Posting writes the transfer event, its movement lines, the updated
              balances and the audit record as a single atomic transaction.
            </p>
          </Panel>

          <Panel title="Scanning" bodyClassName="p-5">
            <p className="flex items-start gap-2.5 text-[12px] leading-relaxed text-muted-foreground">
              <ScanLine className="mt-px size-4 shrink-0" strokeWidth={1.5} />
              On a tablet or phone, container fields accept a QR scan directly.
              Scanning is preferred over typing — it removes the most common source
              of custody error.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  warn,
}: {
  label: string;
  value: number;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd
        className={cn("font-mono text-[14px] tabular-nums", warn && "text-warning")}
      >
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
