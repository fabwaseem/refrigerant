"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ScanLine, TriangleAlert } from "lucide-react";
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
import { createSampleAction } from "../actions";
import { formatKg } from "@/lib/format";

export type SampleableContainer = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
};

export type LaboratoryOption = { id: string; name: string; accreditation: string | null };

/** Methods the form offers. Free text is still accepted server-side. */
const METHODS = [
  "Liquid phase draw",
  "Vapour phase draw",
  "Cylinder decant",
  "In-line sampling port",
];

export function SampleForm({
  projectId,
  containers,
  laboratories,
}: {
  projectId: string;
  containers: SampleableContainer[];
  laboratories: LaboratoryOption[];
}) {
  const router = useRouter();
  const [containerId, setContainerId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [seal, setSeal] = useState("");
  const [method, setMethod] = useState("");
  const [laboratoryId, setLaboratoryId] = useState("");
  const [sampledAt, setSampledAt] = useState(() => localNow());
  const [saving, setSaving] = useState(false);

  const container = containers.find((c) => c.id === containerId);
  const amount = parseFloat(quantity) || 0;

  const errors: string[] = [];
  if (container && amount > container.balance) {
    errors.push(
      `${container.code} holds ${formatKg(container.balance)} kg — a ${formatKg(amount)} kg draw cannot be taken from it.`,
    );
  }

  const complete = Boolean(containerId && seal.trim() && sampledAt);
  const canSave = complete && errors.length === 0;

  async function save() {
    setSaving(true);
    const result = await createSampleAction({
      projectId,
      sourceContainerId: containerId,
      sampleQuantity: quantity || undefined,
      sampledAt: new Date(sampledAt).toISOString(),
      samplingMethod: method || undefined,
      sealReference: seal,
      laboratoryOrganisationId: laboratoryId || undefined,
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Sample not registered", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description:
        amount > 0
          ? `${formatKg(amount)} kg has been withdrawn from ${container?.code} in the ledger.`
          : "Chain of custody started.",
    });
    router.push(`/dashboard/samples/${result.reference}`);
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="flex flex-col gap-4 lg:col-span-7">
        <Panel title="Source" bodyClassName="p-4">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Container</Label>
              <Select
                value={containerId || undefined}
                onValueChange={(v: string | null) => setContainerId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Scan or select the container being sampled" />
                </SelectTrigger>
                <SelectContent>
                  {containers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="font-mono">{c.code}</span>
                      <span className="ml-2 text-muted-foreground">
                        {formatKg(c.balance)} kg held
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {containers.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No container currently holds material, so there is nothing to sample.
                </p>
              ) : null}
            </div>

            {container ? (
              <FieldGrid columns={2} className="rounded-lg border bg-background p-3">
                <Field label="Type">{container.containerType}</Field>
                <Field label="Current balance" mono>
                  {formatKg(container.balance)} kg
                </Field>
              </FieldGrid>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="quantity" className="text-[12px]">
                  Sample mass drawn
                </Label>
                <div className="relative">
                  <Input
                    id="quantity"
                    inputMode="decimal"
                    placeholder="0.250"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="h-9 pr-8 text-right font-mono text-[13px] tabular-nums"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                    kg
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  This mass leaves the container in the ledger. Leave blank for a
                  vapour draw with no measurable loss.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seal" className="text-[12px]">
                  Seal reference
                </Label>
                <Input
                  id="seal"
                  placeholder="e.g. SEAL-004821"
                  value={seal}
                  onChange={(e) => setSeal(e.target.value)}
                  className="h-9 font-mono text-[13px]"
                />
                <p className="text-[11px] text-muted-foreground">
                  Required — it is what ties the laboratory result to this physical
                  material.
                </p>
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="Sampling" bodyClassName="p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sampled-at" className="text-[12px]">
                Sampled at
              </Label>
              <Input
                id="sampled-at"
                type="datetime-local"
                value={sampledAt}
                onChange={(e) => setSampledAt(e.target.value)}
                className="h-9 text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[12px]">Method</Label>
              <Select
                value={method || undefined}
                onValueChange={(v: string | null) => setMethod(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Select a sampling method" />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[12px]">Laboratory</Label>
              <Select
                value={laboratoryId || undefined}
                onValueChange={(v: string | null) => setLaboratoryId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Assign later if not yet decided" />
                </SelectTrigger>
                <SelectContent>
                  {laboratories.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                      {l.accreditation ? (
                        <span className="ml-2 text-muted-foreground">
                          {l.accreditation}
                        </span>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </Panel>
      </div>

      <div className="lg:col-span-5">
        <div className="sticky top-20 flex flex-col gap-4">
          <Panel title="Effect on inventory" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <Row label="Container balance" value={container?.balance ?? 0} />
              <Row label="Sample drawn" value={amount} warn={amount > 0} />
              <Row
                label="Remaining"
                value={Math.max((container?.balance ?? 0) - amount, 0)}
              />
            </dl>

            {errors.length > 0 ? (
              <ul className="mt-4 space-y-1.5 border-t pt-4">
                {errors.map((error) => (
                  <li
                    key={error}
                    className="flex items-start gap-2 text-[12px] text-critical"
                  >
                    <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                    {error}
                  </li>
                ))}
              </ul>
            ) : null}

            <Button
              className="mt-5 h-10 w-full text-[13px]"
              disabled={!canSave || saving}
              onClick={save}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                  Registering sample…
                </>
              ) : (
                "Register sample"
              )}
            </Button>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              A drawn sample physically leaves the cylinder, so it is posted as a
              withdrawal against the container. Recording it any other way would leave
              the balance overstating by exactly the sample mass.
            </p>
          </Panel>

          <Panel title="Scanning" bodyClassName="p-5">
            <p className="flex items-start gap-2.5 text-[12px] leading-relaxed text-muted-foreground">
              <ScanLine className="mt-px size-4 shrink-0" strokeWidth={1.5} />
              On a tablet or phone, the container and seal fields accept a scan
              directly — preferred over typing, which is where custody errors start.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd
        className={
          warn
            ? "font-mono text-[14px] text-warning tabular-nums"
            : "font-mono text-[14px] tabular-nums"
        }
      >
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}

/** `datetime-local` wants local wall-clock, not an ISO instant. */
function localNow(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}
