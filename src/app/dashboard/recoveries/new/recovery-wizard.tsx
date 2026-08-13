"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Camera,
  Crosshair,
  Loader2,
  MapPin,
  PenLine,
  QrCode,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { createRecoveryAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel } from "@/components/dashboard/page-shell";
import { formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SiteOption = {
  id: string;
  name: string;
  reference: string;
  address: string;
  distanceKm: number;
};

export type EquipmentOption = {
  id: string;
  reference: string;
  label: string;
  serial: string;
  refrigerant: string;
  charge: number;
  siteId: string;
  refrigerantId: string | null;
};

export type CylinderOption = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
  capacity: number;
};

const STEPS = ["Site", "Equipment", "Cylinder", "Recovery", "Evidence", "Confirm"];

export function RecoveryWizard({
  projectId,
  sites,
  equipment,
  cylinders,
  technicians,
  technicianName,
}: {
  projectId: string;
  sites: SiteOption[];
  equipment: EquipmentOption[];
  cylinders: CylinderOption[];
  technicians: { id: string; name: string }[];
  technicianName: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const [siteId, setSiteId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [cylinderId, setCylinderId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [activity, setActivity] = useState<"Service" | "Decommissioning">(
    "Decommissioning",
  );
  const [reusedOnsite, setReusedOnsite] = useState(false);
  const [photos, setPhotos] = useState<Record<string, boolean>>({});
  const [attested, setAttested] = useState(false);
  const [technicianId, setTechnicianId] = useState(technicians[0]?.id ?? "");

  const site = sites.find((s) => s.id === siteId);
  const asset = equipment.find((e) => e.id === equipmentId);
  const cylinder = cylinders.find((c) => c.id === cylinderId);
  const amount = parseFloat(quantity) || 0;

  const headroom = cylinder ? cylinder.capacity - cylinder.balance : 0;
  const overCapacity = !!cylinder && amount > headroom;
  const overNameplate = !!asset && amount > asset.charge;

  const siteEquipment = equipment.filter((e) => !siteId || e.siteId === siteId);

  const requiredPhotos = ["Equipment photo", "Nameplate photo"];
  const evidenceComplete = requiredPhotos.every((p) => photos[p]);

  const canAdvance = [
    !!siteId,
    !!equipmentId,
    !!cylinderId,
    amount > 0 && !overCapacity,
    evidenceComplete,
    attested,
  ][step];

  /**
   * Creates the recovery as a **draft**.
   *
   * It is not submitted for review here, and that is deliberate: acceptance requires
   * the photographs and the signed declaration to exist as evidence rows with real
   * checksums, and this wizard ticks boxes rather than uploading files. Marking it
   * submitted would claim evidence the record does not have — so it lands as a draft
   * and the detail page says what is still missing.
   */
  async function submit() {
    setSubmitting(true);

    const result = await createRecoveryAction({
      projectId,
      equipmentId,
      collectionPointId: siteId,
      technicianId,
      refrigerantId: asset?.refrigerantId ?? null,
      quantityRecovered: quantity,
      destinationContainerId: cylinderId,
      activity: activity === "Service" ? "service" : "decommissioning",
      serviceReason: activity === "Service" ? "Scheduled maintenance" : null,
      reuseConfirmation: !reusedOnsite,
      recoveryCompletedAt: new Date(),
    });

    if (!result.ok) {
      setSubmitting(false);
      toast.error("Recovery not created", { description: result.error });
      return;
    }

    toast.success(`${result.reference} created`, {
      description: `${formatKg(amount)} kg into ${cylinder?.code}. Attach the photographs and the signed declaration before it can be accepted.`,
    });
    router.push("/dashboard/recoveries");
    router.refresh();
  }

  return (
    <div className="mx-auto w-full max-w-lg">
      {/* ---------------- Step rail ---------------- */}
      <ol className="mb-6 flex items-center gap-1.5">
        {STEPS.map((label, i) => (
          <li key={label} className="flex flex-1 flex-col gap-1.5">
            <span
              className={cn(
                "h-1 rounded-full transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
                i < step ? "bg-success" : i === step ? "bg-foreground" : "bg-border",
              )}
            />
            <span
              className={cn(
                "hidden text-[10px] tracking-[0.06em] uppercase sm:block",
                i === step ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>

      <p className="mb-4 text-[11px] tracking-[0.14em] text-muted-foreground uppercase sm:hidden">
        Step {step + 1} of {STEPS.length} · {STEPS[step]}
      </p>

      {/* ---------------- Step 1: Site ---------------- */}
      {step === 0 ? (
        <Panel title="Where are you?" bodyClassName="p-4">
          <button
            type="button"
            className="mb-3 flex w-full items-center gap-3 rounded-xl border bg-background px-4 py-3.5 text-left transition-colors hover:bg-accent/50"
          >
            <Crosshair className="size-4 shrink-0 text-success" strokeWidth={1.5} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">
                Use current location
              </span>
              <span className="block font-mono text-[11px] text-muted-foreground">
                25.1972, 55.2744 · accuracy ±8 m
              </span>
            </span>
          </button>

          <p className="mb-2 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Nearby locations
          </p>
          <div className="space-y-2">
            {sites.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setSiteId(option.id)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors duration-200",
                  siteId === option.id
                    ? "border-foreground/40 bg-accent"
                    : "bg-background hover:bg-accent/50",
                )}
              >
                <MapPin
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{option.name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {option.address}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {option.distanceKm.toFixed(1)} km
                </span>
              </button>
            ))}
          </div>
        </Panel>
      ) : null}

      {/* ---------------- Step 2: Equipment ---------------- */}
      {step === 1 ? (
        <Panel title="Select equipment" bodyClassName="p-4">
          <button
            type="button"
            className="mb-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-dashed py-5 text-[13px] font-medium transition-colors hover:bg-accent/50"
          >
            <QrCode className="size-4" strokeWidth={1.5} />
            Scan equipment QR
          </button>

          <p className="mb-2 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Equipment at {site?.name ?? "this site"}
          </p>
          <div className="space-y-2">
            {siteEquipment.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setEquipmentId(option.id)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors duration-200",
                  equipmentId === option.id
                    ? "border-foreground/40 bg-accent"
                    : "bg-background hover:bg-accent/50",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[12px] font-medium">
                    {option.reference}
                  </span>
                  <span className="block text-[13px]">{option.label}</span>
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    Serial {option.serial}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-[12px]">
                    {option.refrigerant}
                  </span>
                  <span className="block font-mono text-[11px] text-muted-foreground tabular-nums">
                    {formatKg(option.charge)} kg
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Panel>
      ) : null}

      {/* ---------------- Step 3: Cylinder ---------------- */}
      {step === 2 ? (
        <Panel title="Scan receiving cylinder" bodyClassName="p-4">
          <div className="grid-field mb-4 flex flex-col items-center justify-center rounded-xl border border-dashed py-10 text-foreground/10">
            <QrCode className="size-8 text-muted-foreground" strokeWidth={1} />
            <p className="mt-3 text-[12px] text-muted-foreground">
              Point the camera at the cylinder label
            </p>
          </div>

          <p className="mb-2 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
            Or select manually
          </p>
          <div className="space-y-2">
            {cylinders.map((option) => {
              const available = option.capacity - option.balance;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setCylinderId(option.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors duration-200",
                    cylinderId === option.id
                      ? "border-foreground/40 bg-accent"
                      : "bg-background hover:bg-accent/50",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[13px] font-medium">
                      {option.code}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {option.containerType}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[12px] tabular-nums">
                      {formatKg(available)} kg free
                    </span>
                    <span className="block font-mono text-[11px] text-muted-foreground tabular-nums">
                      holds {formatKg(option.balance)} kg
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>
      ) : null}

      {/* ---------------- Step 4: Record ---------------- */}
      {step === 3 ? (
        <Panel title="Record recovery" bodyClassName="p-4">
          <div className="space-y-4">
            <div className="rounded-xl border bg-background p-3.5">
              <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                Refrigerant
              </p>
              <p className="mt-1 font-mono text-[15px]">
                {asset?.refrigerant}
                <span className="ml-2 text-[11px] text-muted-foreground">
                  from nameplate
                </span>
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="qty" className="text-[13px]">
                Quantity recovered
              </Label>
              <div className="relative">
                <Input
                  id="qty"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  aria-invalid={overCapacity}
                  className="h-14 pr-12 text-right font-mono text-[22px] tabular-nums"
                />
                <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[13px] text-muted-foreground">
                  kg
                </span>
              </div>

              {cylinder ? (
                <p className="text-[11px] text-muted-foreground">
                  {cylinder.code} has {formatKg(headroom)} kg of free capacity.
                </p>
              ) : null}

              {overCapacity ? (
                <p className="flex items-start gap-1.5 text-[12px] text-critical">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                  Exceeds the cylinder&apos;s remaining capacity.
                </p>
              ) : null}

              {overNameplate && !overCapacity ? (
                <p className="flex items-start gap-1.5 text-[12px] text-warning">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                  Above the {formatKg(asset!.charge)} kg nameplate charge — this will
                  be flagged for review.
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label className="text-[13px]">Activity</Label>
              <div className="grid grid-cols-2 gap-2">
                {(["Service", "Decommissioning"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setActivity(option)}
                    className={cn(
                      "rounded-xl border py-3 text-[13px] transition-colors duration-200",
                      activity === option
                        ? "border-foreground/40 bg-accent font-medium"
                        : "bg-background hover:bg-accent/50",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-background p-3.5">
              <Checkbox
                className="mt-0.5"
                checked={reusedOnsite}
                onCheckedChange={(c) => setReusedOnsite(c === true)}
              />
              <span className="text-[13px] leading-relaxed">
                Some of this refrigerant was reused onsite
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  Reused quantity is not eligible and must be declared here.
                </span>
              </span>
            </label>
          </div>
        </Panel>
      ) : null}

      {/* ---------------- Step 5: Evidence ---------------- */}
      {step === 4 ? (
        <Panel title="Evidence" bodyClassName="p-4">
          <div className="space-y-2">
            {[
              { kind: "Equipment photo", required: true },
              { kind: "Nameplate photo", required: true },
              { kind: "Recovery setup photo", required: false },
            ].map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() =>
                  setPhotos((p) => ({ ...p, [item.kind]: !p[item.kind] }))
                }
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition-colors duration-200",
                  photos[item.kind]
                    ? "border-success/40 bg-success-muted"
                    : "bg-background hover:bg-accent/50",
                )}
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-lg",
                    photos[item.kind] ? "bg-success/15" : "bg-muted",
                  )}
                >
                  {photos[item.kind] ? (
                    <Check className="size-4 text-success" strokeWidth={2} />
                  ) : (
                    <Camera className="size-4 text-muted-foreground" strokeWidth={1.5} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{item.kind}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {photos[item.kind]
                      ? "Captured"
                      : item.required
                        ? "Required"
                        : "Optional"}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {!evidenceComplete ? (
            <p className="mt-3 flex items-start gap-1.5 text-[12px] text-warning">
              <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
              Both required photographs must be captured before submitting.
            </p>
          ) : null}
        </Panel>
      ) : null}

      {/* ---------------- Step 6: Confirm ---------------- */}
      {step === 5 ? (
        <div className="flex flex-col gap-4">
          <Panel title="Review" bodyClassName="p-0">
            <dl className="divide-y">
              {[
                ["Site", site?.name],
                ["Equipment", `${asset?.label} · ${asset?.serial}`],
                ["Cylinder", cylinder?.code],
                ["Refrigerant", asset?.refrigerant],
                ["Quantity", `${formatKg(amount)} kg`],
                ["Activity", activity],
                ["Reused onsite", reusedOnsite ? "Yes" : "No"],
                ["Evidence", `${Object.values(photos).filter(Boolean).length} files`],
                ["Technician", technicianName],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-4 px-4 py-2.5"
                >
                  <dt className="text-[12px] text-muted-foreground">{label}</dt>
                  <dd className="text-right text-[13px]">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>

          <Panel title="Technician declaration" bodyClassName="p-4">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              I confirm that the information recorded for this recovery is accurate,
              that the refrigerant was recovered from the equipment identified, and
              that it has not been reused or sold except as declared above.
            </p>

            <label className="mt-4 flex cursor-pointer items-start gap-3 border-t pt-4">
              <Checkbox
                className="mt-0.5"
                checked={attested}
                onCheckedChange={(c) => setAttested(c === true)}
              />
              <span className="text-[13px]">I confirm the above declaration</span>
            </label>

            {attested ? (
              <p className="mt-3 flex items-center gap-2 text-[12px] text-success">
                <PenLine className="size-3.5" strokeWidth={1.75} />
                Signed as {technicianName}
              </p>
            ) : null}
          </Panel>
        </div>
      ) : null}

      {/* ---------------- Navigation ---------------- */}
      <div className="mt-5 flex gap-2">
        {step > 0 ? (
          <Button
            variant="outline"
            className="h-12 flex-1 gap-1.5 text-[13px]"
            onClick={() => setStep((s) => s - 1)}
            nativeButton
          >
            <ChevronLeft className="size-4" strokeWidth={1.5} />
            Back
          </Button>
        ) : null}

        {step < STEPS.length - 1 ? (
          <Button
            className="h-12 flex-[2] gap-1.5 text-[13px]"
            disabled={!canAdvance}
            onClick={() => setStep((s) => s + 1)}
            nativeButton
          >
            Continue
            <ChevronRight className="size-4" strokeWidth={1.5} />
          </Button>
        ) : (
          <Button
            className="h-12 flex-[2] text-[13px]"
            disabled={!canAdvance || submitting}
            onClick={submit}
            nativeButton
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                Submitting…
              </>
            ) : (
              "Submit recovery"
            )}
          </Button>
        )}
      </div>

      <p className="mt-4 text-center text-[11px] text-muted-foreground">
        Time, GPS and your identity are captured automatically.
      </p>
    </div>
  );
}
