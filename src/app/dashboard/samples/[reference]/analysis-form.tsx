"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { submitAnalysisAction } from "../actions";
import { cn } from "@/lib/utils";

export type SpeciesOption = { id: string; code: string; gwp: number; eligible: boolean };

type ComponentLine = { refrigerantId: string; speciesCode: string; concentration: string };

/**
 * Laboratory result entry.
 *
 * The effective GWP and eligible mass previewed here are the **same arithmetic** the
 * server runs, shown so the analyst can sanity-check a transposed figure before
 * submitting. They are recomputed server-side regardless: this preview is a
 * convenience, never the stored value (REQ-54).
 */
export function AnalysisForm({
  sampleId,
  species,
  tolerance,
  isRevision,
}: {
  sampleId: string;
  species: SpeciesOption[];
  tolerance: number;
  isRevision: boolean;
}) {
  const router = useRouter();
  const [components, setComponents] = useState<ComponentLine[]>([
    { refrigerantId: "", speciesCode: "", concentration: "" },
  ]);
  const [reportNumber, setReportNumber] = useState("");
  const [analysisDate, setAnalysisDate] = useState("");
  const [method, setMethod] = useState("");
  const [accreditation, setAccreditation] = useState("");
  const [moisture, setMoisture] = useState("");
  const [residue, setResidue] = useState("");
  const [deviations, setDeviations] = useState("");
  const [saving, setSaving] = useState(false);

  const byId = new Map(species.map((s) => [s.id, s]));

  const filled = components.filter(
    (c) => (c.refrigerantId || c.speciesCode.trim()) && c.concentration,
  );

  const total = filled.reduce((sum, c) => sum + (parseFloat(c.concentration) || 0), 0);
  const reconciles = Math.abs(total - 100) <= tolerance;

  const previewGwp = filled.reduce((sum, c) => {
    const match = byId.get(c.refrigerantId);
    return sum + (match ? (match.gwp * (parseFloat(c.concentration) || 0)) / 100 : 0);
  }, 0);

  const previewEligible = filled.reduce((sum, c) => {
    const match = byId.get(c.refrigerantId);
    return sum + (match?.eligible ? parseFloat(c.concentration) || 0 : 0);
  }, 0);

  const unidentified = filled.filter((c) => !byId.get(c.refrigerantId));
  const canSave = filled.length > 0 && reconciles && !saving;

  async function save() {
    setSaving(true);
    const result = await submitAnalysisAction({
      sampleId,
      laboratoryReportNumber: reportNumber || undefined,
      analysisDate: analysisDate || undefined,
      analysisMethod: method || undefined,
      accreditationStatus: accreditation || undefined,
      moistureResultPpm: moisture || undefined,
      residueResultPercent: residue || undefined,
      deviations: deviations || undefined,
      components: filled.map((c) => ({
        refrigerantId: c.refrigerantId || null,
        speciesCode: c.refrigerantId
          ? (byId.get(c.refrigerantId)?.code ?? c.speciesCode)
          : c.speciesCode.trim(),
        concentrationPercent: c.concentration,
      })),
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Result not recorded", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: `Effective GWP ${Number(result.effectiveGwp).toLocaleString("en-GB")} · eligible mass ${Number(result.eligibleMassPercent).toFixed(1)}%`,
    });
    router.refresh();
  }

  return (
    <Panel
      title={isRevision ? "Enter a revised result" : "Enter laboratory result"}
      bodyClassName="p-4"
      action={
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 text-[12px]"
          onClick={() =>
            setComponents((c) => [
              ...c,
              { refrigerantId: "", speciesCode: "", concentration: "" },
            ])
          }
        >
          <Plus className="size-3.5" strokeWidth={1.75} />
          Add species
        </Button>
      }
    >
      {isRevision ? (
        <p className="mb-4 rounded-lg border border-warning/30 bg-warning-muted px-3 py-2 text-[12px] text-warning-foreground dark:text-warning">
          Submitting this supersedes the current result. The previous version is kept
          in full and stays readable — nothing is edited in place.
        </p>
      ) : null}

      <div className="space-y-3">
        {components.map((line, index) => {
          const match = byId.get(line.refrigerantId);
          return (
            <div key={index} className="rounded-lg border bg-background p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 space-y-2">
                  <Select
                    value={line.refrigerantId || undefined}
                    onValueChange={(v: string | null) =>
                      setComponents((c) =>
                        c.map((l, i) =>
                          i === index ? { ...l, refrigerantId: v ?? "" } : l,
                        ),
                      )
                    }
                  >
                    <SelectTrigger className="h-9 w-full text-[13px]">
                      <SelectValue placeholder="Select a species" />
                    </SelectTrigger>
                    <SelectContent>
                      {species.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          <span className="font-mono">{s.code}</span>
                          <span className="ml-2 text-muted-foreground">
                            GWP {s.gwp.toLocaleString("en-GB")}
                            {s.eligible ? "" : " · ineligible"}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {!line.refrigerantId ? (
                    <Input
                      placeholder="…or type an unidentified peak, e.g. UNKNOWN-1"
                      value={line.speciesCode}
                      onChange={(e) =>
                        setComponents((c) =>
                          c.map((l, i) =>
                            i === index ? { ...l, speciesCode: e.target.value } : l,
                          ),
                        )
                      }
                      className="h-9 font-mono text-[13px]"
                    />
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      GWP {match?.gwp.toLocaleString("en-GB")} ·{" "}
                      {match?.eligible ? "eligible" : "not creditable"}
                    </p>
                  )}
                </div>

                <div className="w-28 shrink-0">
                  <div className="relative">
                    <Input
                      inputMode="decimal"
                      placeholder="0.0"
                      value={line.concentration}
                      onChange={(e) =>
                        setComponents((c) =>
                          c.map((l, i) =>
                            i === index ? { ...l, concentration: e.target.value } : l,
                          ),
                        )
                      }
                      className="h-9 pr-7 text-right font-mono text-[13px] tabular-nums"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-muted-foreground">
                      %
                    </span>
                  </div>
                </div>

                {components.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setComponents((c) => c.filter((_, i) => i !== index))
                    }
                    aria-label="Remove species"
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

      {/* ---------------- Derived figures ---------------- */}
      <div className="mt-4 rounded-lg border bg-muted/40 p-4">
        <div
          className={cn(
            "flex items-center justify-between",
            filled.length === 0
              ? "text-muted-foreground"
              : reconciles
                ? "text-success"
                : "text-critical",
          )}
        >
          <span className="flex items-center gap-1.5 text-[13px] font-medium">
            {filled.length === 0 ? null : reconciles ? (
              <Check className="size-4" strokeWidth={2} />
            ) : (
              <TriangleAlert className="size-4" strokeWidth={1.75} />
            )}
            Composition total
          </span>
          <span className="font-mono text-[15px] font-medium tabular-nums">
            {total.toFixed(1)}%
          </span>
        </div>

        <dl className="mt-3 space-y-2 border-t pt-3">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-[12px] text-muted-foreground">Effective GWP</dt>
            <dd className="font-mono text-[14px] tabular-nums">
              {previewGwp > 0 ? previewGwp.toLocaleString("en-GB") : "—"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-[12px] text-muted-foreground">Eligible mass</dt>
            <dd className="font-mono text-[14px] tabular-nums">
              {filled.length > 0 ? `${previewEligible.toFixed(1)}%` : "—"}
            </dd>
          </div>
        </dl>

        {!reconciles && filled.length > 0 ? (
          <p className="mt-3 text-[12px] text-critical">
            Must reconcile to 100% within ±{tolerance}%. Check for a missing species or
            a transposed figure.
          </p>
        ) : null}

        {unidentified.length > 0 ? (
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            {unidentified.length} unidentified{" "}
            {unidentified.length === 1 ? "species carries" : "species carry"} mass but
            neither GWP nor eligibility — an unidentified fraction is not creditable.
          </p>
        ) : null}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Both figures are recomputed server-side from the rows above. What is shown
          here is a preview, not the stored value.
        </p>
      </div>

      {/* ---------------- Report metadata ---------------- */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="report-number" className="text-[12px]">
            Laboratory report number
          </Label>
          <Input
            id="report-number"
            value={reportNumber}
            onChange={(e) => setReportNumber(e.target.value)}
            className="h-9 font-mono text-[13px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="analysis-date" className="text-[12px]">
            Analysis date
          </Label>
          <Input
            id="analysis-date"
            type="date"
            value={analysisDate}
            onChange={(e) => setAnalysisDate(e.target.value)}
            className="h-9 text-[13px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="method" className="text-[12px]">
            Method
          </Label>
          <Input
            id="method"
            placeholder="e.g. GC-MS"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-9 text-[13px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="accreditation" className="text-[12px]">
            Accreditation
          </Label>
          <Input
            id="accreditation"
            placeholder="e.g. ISO/IEC 17025"
            value={accreditation}
            onChange={(e) => setAccreditation(e.target.value)}
            className="h-9 text-[13px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="moisture" className="text-[12px]">
            Moisture (ppm)
          </Label>
          <Input
            id="moisture"
            inputMode="decimal"
            value={moisture}
            onChange={(e) => setMoisture(e.target.value)}
            className="h-9 text-right font-mono text-[13px] tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="residue" className="text-[12px]">
            Residue (%)
          </Label>
          <Input
            id="residue"
            inputMode="decimal"
            value={residue}
            onChange={(e) => setResidue(e.target.value)}
            className="h-9 text-right font-mono text-[13px] tabular-nums"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="deviations" className="text-[12px]">
            Deviations from method
          </Label>
          <Textarea
            id="deviations"
            value={deviations}
            onChange={(e) => setDeviations(e.target.value)}
            className="min-h-16 text-[13px]"
          />
        </div>
      </div>

      <Button
        className="mt-4 h-10 w-full text-[13px]"
        disabled={!canSave}
        onClick={save}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Recording result…
          </>
        ) : isRevision ? (
          "Submit revised result"
        ) : (
          "Submit result for review"
        )}
      </Button>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Submitting sends the result for quality review. It cannot be accepted until the
        laboratory report is attached as evidence.
      </p>
    </Panel>
  );
}
