"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { updateProjectConfigAction } from "../admin-actions";
import { formatKg } from "@/lib/format";

export type ConfigValues = {
  toleranceReceiptKg: string;
  toleranceTransferKg: string;
  toleranceShipmentPercent: string;
  toleranceCompositionPercent: string;
  severityMaterialMultiplier: string;
  severityBlockingMultiplier: string;
  requireEquipmentPhoto: boolean;
  requireNameplatePhoto: boolean;
  requireWeighingPhoto: boolean;
  requireScaleCalibration: boolean;
  requireAttestation: boolean;
  blockOverCapacity: boolean;
};

/**
 * The rules, made editable.
 *
 * The severity band preview is the point of this screen: a tolerance on its own is an
 * abstract number, and what an administrator actually needs to see is what it *does* —
 * where the warning band ends and where a transaction starts being refused outright.
 */
export function ConfigForm({
  projectId,
  initial,
  canEdit,
}: {
  projectId: string;
  initial: ConfigValues;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ConfigValues>(initial);
  const [pending, start] = useTransition();

  const set = <K extends keyof ConfigValues>(key: K, value: ConfigValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const material = Number(values.severityMaterialMultiplier);
  const blocking = Number(values.severityBlockingMultiplier);

  const multipliersValid =
    Number.isFinite(material) &&
    Number.isFinite(blocking) &&
    material >= 1 &&
    blocking >= material;

  const dirty = (Object.keys(initial) as (keyof ConfigValues)[]).some(
    (k) => values[k] !== initial[k],
  );

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Tolerances" bodyClassName="p-5">
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Each compares two independent measurements of the same physical quantity. A
          difference inside the tolerance is recorded and passes silently; beyond it, an
          exception is raised.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="receipt"
            label="Receipt"
            unit="kg"
            hint="Declared recoveries into a cylinder vs its measured net at facility receipt."
            value={values.toleranceReceiptKg}
            onChange={(v) => set("toleranceReceiptKg", v)}
            disabled={!canEdit}
          />
          <NumberField
            id="transfer"
            label="Transfer"
            unit="kg"
            hint="What the sources released vs what the destination scale read."
            value={values.toleranceTransferKg}
            onChange={(v) => set("toleranceTransferKg", v)}
            disabled={!canEdit}
          />
          <NumberField
            id="shipment"
            label="Shipment"
            unit="%"
            hint="A percentage of the load, not a flat mass — 0.3 kg means something different on a cylinder than on a tanker."
            value={values.toleranceShipmentPercent}
            onChange={(v) => set("toleranceShipmentPercent", v)}
            disabled={!canEdit}
          />
          <NumberField
            id="composition"
            label="Composition"
            unit="%"
            hint="How far the sum of laboratory component percentages may sit from 100%."
            value={values.toleranceCompositionPercent}
            onChange={(v) => set("toleranceCompositionPercent", v)}
            disabled={!canEdit}
          />
        </div>
      </Panel>

      <Panel title="Severity bands" bodyClassName="p-5">
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Severity is derived from how far a variance exceeds the tolerance{" "}
          <span className="font-mono">T</span>, never from a hard-coded percentage.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="material"
            label="Material multiplier"
            unit="× T"
            hint="Above this, an exception blocks the reporting-period lock."
            value={values.severityMaterialMultiplier}
            onChange={(v) => set("severityMaterialMultiplier", v)}
            disabled={!canEdit}
          />
          <NumberField
            id="blocking"
            label="Blocking multiplier"
            unit="× T"
            hint="Above this, the transaction itself is refused."
            value={values.severityBlockingMultiplier}
            onChange={(v) => set("severityBlockingMultiplier", v)}
            disabled={!canEdit}
          />
        </div>

        {!multipliersValid ? (
          <p className="mt-3 flex items-start gap-2 text-[12px] text-critical">
            <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
            {material < 1 || blocking < 1
              ? "A multiplier below 1 would make a variance inside tolerance more severe than one outside it."
              : "The blocking multiplier must be at least the material one — otherwise a variance could refuse the transaction without ever blocking the period lock."}
          </p>
        ) : (
          <BandPreview
            tolerance={Number(values.toleranceTransferKg)}
            material={material}
            blocking={blocking}
          />
        )}
      </Panel>

      <Panel title="Required evidence" bodyClassName="p-5">
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Which documents a recovery must carry before it can be accepted. Enforced
          server-side at acceptance, not merely prompted for in the form.
        </p>

        <div className="space-y-3">
          {(
            [
              ["requireEquipmentPhoto", "Equipment photograph"],
              ["requireNameplatePhoto", "Nameplate photograph"],
              ["requireAttestation", "Technician attestation"],
              ["requireWeighingPhoto", "Weighing photograph"],
              ["requireScaleCalibration", "Scale calibration reference"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5">
              <Checkbox
                checked={values[key]}
                disabled={!canEdit}
                onCheckedChange={(checked: boolean) => set(key, checked)}
              />
              <span className="text-[13px]">{label}</span>
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Posting rules" bodyClassName="p-5">
        <label className="flex cursor-pointer items-start gap-2.5">
          <Checkbox
            checked={values.blockOverCapacity}
            disabled={!canEdit}
            onCheckedChange={(checked: boolean) => set("blockOverCapacity", checked)}
          />
          <span className="min-w-0">
            <span className="block text-[13px]">
              Refuse a movement that would exceed a container&rsquo;s capacity
            </span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
              With this off, an over-capacity destination is allowed and left for the
              exception queue. Most operations want it on — a cylinder that reads over
              its rated capacity usually means a mistyped weight rather than a full one.
            </span>
          </span>
        </label>
      </Panel>

      {canEdit ? (
        <div className="flex items-center gap-3">
          <Button
            className="h-10 text-[13px]"
            disabled={!dirty || !multipliersValid || pending}
            onClick={() =>
              start(async () => {
                const result = await updateProjectConfigAction(projectId, values);
                if (!result.ok) {
                  toast.error("Not saved", { description: result.error });
                  return;
                }
                toast.success(result.message);
                router.refresh();
              })
            }
          >
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                Saving…
              </>
            ) : (
              "Save configuration"
            )}
          </Button>

          {dirty ? (
            <Button
              variant="ghost"
              className="h-10 text-[13px]"
              disabled={pending}
              onClick={() => setValues(initial)}
            >
              Discard changes
            </Button>
          ) : null}

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Applies to future comparisons only. Exceptions already raised keep the
            tolerance that applied when they were raised.
          </p>
        </div>
      ) : (
        <p className="text-[12px] text-muted-foreground">
          Your role cannot change project configuration.
        </p>
      )}
    </div>
  );
}

function NumberField({
  id,
  label,
  unit,
  hint,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  unit: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[12px]">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 pr-12 text-right font-mono text-[13px] tabular-nums"
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
          {unit}
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  );
}

/** What the numbers above actually mean, on the transfer tolerance. */
function BandPreview({
  tolerance,
  material,
  blocking,
}: {
  tolerance: number;
  material: number;
  blocking: number;
}) {
  if (!Number.isFinite(tolerance) || tolerance <= 0) return null;

  const bands = [
    { label: "Informational", range: `≤ ${formatKg(tolerance)} kg`, tone: "bg-muted-foreground/30" },
    {
      label: "Warning",
      range: `≤ ${formatKg(tolerance * material)} kg`,
      tone: "bg-warning",
    },
    {
      label: "Material · blocks period lock",
      range: `≤ ${formatKg(tolerance * blocking)} kg`,
      tone: "bg-critical/70",
    },
    {
      label: "Blocking · refuses the transaction",
      range: `> ${formatKg(tolerance * blocking)} kg`,
      tone: "bg-critical",
    },
  ];

  return (
    <div className="mt-5 border-t pt-4">
      <p className="mb-3 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        On a transfer, that means
      </p>
      <ul className="space-y-2">
        {bands.map((band) => (
          <li key={band.label} className="flex items-center gap-3">
            <span className={`h-2 w-2 shrink-0 rounded-full ${band.tone}`} />
            <span className="flex-1 text-[12px]">{band.label}</span>
            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
              {band.range}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
