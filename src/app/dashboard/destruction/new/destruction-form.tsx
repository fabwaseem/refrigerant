"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Panel, Field, FieldGrid } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createDestructionAction } from "../actions";
import { formatDate, formatKg } from "@/lib/format";

export type FeedCandidate = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
  shipmentReference: string | null;
};

export type FacilityOption = {
  id: string;
  name: string;
  permitReference: string | null;
  permitExpiry: string | null;
  dre: string | null;
  technology: string | null;
};

export type AnalysisOption = {
  id: string;
  sampleReference: string;
  effectiveGwp: number;
  eligibleMassPercent: number;
};

export type ShipmentOption = { id: string; reference: string; facilityId: string };

export function DestructionForm({
  projectId,
  containers,
  facilities,
  analyses,
  shipments,
}: {
  projectId: string;
  containers: FeedCandidate[];
  facilities: FacilityOption[];
  analyses: AnalysisOption[];
  shipments: ShipmentOption[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [facilityId, setFacilityId] = useState("");
  const [analysisId, setAnalysisId] = useState("");
  const [shipmentId, setShipmentId] = useState("");
  const [batch, setBatch] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const facility = facilities.find((f) => f.id === facilityId);
  const analysis = analyses.find((a) => a.id === analysisId);
  const chosen = containers.filter((c) => selected.has(c.id));

  const feed = chosen.reduce((sum, c) => sum + c.balance, 0);
  const eligible = analysis ? (feed * analysis.eligibleMassPercent) / 100 : 0;

  const permitLapsed =
    facility?.permitExpiry != null && new Date(facility.permitExpiry) < new Date(date);

  const canSave =
    chosen.length > 0 && Boolean(facilityId) && Boolean(date) && !permitLapsed && !saving;

  async function save() {
    setSaving(true);
    const result = await createDestructionAction({
      projectId,
      destructionFacilityId: facilityId,
      shipmentId: shipmentId || undefined,
      labAnalysisId: analysisId || undefined,
      destructionDate: new Date(`${date}T12:00:00`).toISOString(),
      batchReference: batch || undefined,
      containerIds: [...selected],
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Destruction not created", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: `${formatKg(feed)} kg fed. Record the certificate figures next.`,
    });
    router.push(`/dashboard/destruction/${result.reference}`);
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="flex flex-col gap-4 lg:col-span-7">
        <Panel
          title="Containers fed"
          bodyClassName="p-0"
          action={
            <span className="text-[12px] text-muted-foreground">
              {chosen.length} selected
            </span>
          }
        >
          {containers.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted-foreground">
              No container currently holds material.
            </p>
          ) : (
            <>
              <ul className="divide-y">
                {containers.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50">
                      <Checkbox
                        checked={selected.has(c.id)}
                        onCheckedChange={(checked: boolean) =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-[13px] font-medium">
                          {c.code}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {c.containerType}
                          {c.shipmentReference ? ` · arrived on ${c.shipmentReference}` : ""}
                        </span>
                      </span>
                      <span className="font-mono text-[13px] tabular-nums">
                        {formatKg(c.balance)}
                        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
                A container is fed in its entirety — a destruction unit is not something
                you can partially decant into and read back. To hold material back,
                transfer it out first.
              </p>
            </>
          )}
        </Panel>

        <Panel title="Event" bodyClassName="p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[12px]">Destruction facility</Label>
              <Select
                value={facilityId || undefined}
                onValueChange={(v: string | null) => setFacilityId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Select the facility" />
                </SelectTrigger>
                <SelectContent>
                  {facilities.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                      {f.dre ? (
                        <span className="ml-2 text-muted-foreground">
                          DRE {Number(f.dre)}%
                        </span>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="destruction-date" className="text-[12px]">
                Destruction date
              </Label>
              <Input
                id="destruction-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch" className="text-[12px]">
                Batch reference
              </Label>
              <Input
                id="batch"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                className="h-9 font-mono text-[13px]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[12px]">Eligibility basis</Label>
              <Select
                value={analysisId || undefined}
                onValueChange={(v: string | null) => setAnalysisId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Select an accepted laboratory analysis" />
                </SelectTrigger>
                <SelectContent>
                  {analyses.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      <span className="font-mono">{a.sampleReference}</span>
                      <span className="ml-2 text-muted-foreground">
                        {a.eligibleMassPercent.toFixed(1)}% eligible · GWP{" "}
                        {a.effectiveGwp.toLocaleString("en-GB")}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {analyses.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No accepted analysis exists yet. The event can be created without one,
                  but its eligible mass will be zero and it cannot be approved.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[12px]">Received shipment</Label>
              <Select
                value={shipmentId || undefined}
                onValueChange={(v: string | null) => setShipmentId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Optional — links the batch to how it arrived" />
                </SelectTrigger>
                <SelectContent>
                  {shipments.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.reference}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {facility ? (
            <FieldGrid columns={2} className="mt-3 rounded-lg border bg-background p-3">
              <Field label="Permit" mono>
                {facility.permitReference ?? "Not recorded"}
              </Field>
              <Field label="Permit expiry" mono>
                {facility.permitExpiry ? formatDate(facility.permitExpiry) : "—"}
              </Field>
              <Field label="Technology" className="col-span-2">
                {facility.technology ?? "Not recorded"}
              </Field>
            </FieldGrid>
          ) : null}

          {permitLapsed ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-critical/30 bg-critical-muted px-3 py-2 text-[12px] text-critical-foreground dark:text-critical">
              <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
              This facility&rsquo;s permit expired before the destruction date. The
              permit is checked against the date of destruction, not today.
            </p>
          ) : null}
        </Panel>
      </div>

      <div className="lg:col-span-5">
        <div className="sticky top-20 flex flex-col gap-4">
          <Panel title="Batch" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <Row label="Feed" value={feed} />
              <Row label="Eligible" value={eligible} muted={!analysis} />
            </dl>

            {!analysis ? (
              <p className="mt-4 rounded-lg border border-warning/30 bg-warning-muted px-3 py-2 text-[12px] text-warning-foreground dark:text-warning">
                With no accepted analysis linked, the eligible mass is zero — not all of
                it. The absence of evidence must not produce the most favourable answer.
              </p>
            ) : (
              <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
                {analysis.eligibleMassPercent.toFixed(1)}% of the feed is creditable
                under {analysis.sampleReference}. The rest is present but not eligible.
              </p>
            )}

            <Button
              className="mt-5 h-10 w-full text-[13px]"
              disabled={!canSave}
              onClick={save}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                  Posting feed…
                </>
              ) : (
                "Create destruction event"
              )}
            </Button>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Creating this empties the selected containers in the ledger. How much was
              actually destroyed comes from the certificate, entered next.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd
        className={
          muted
            ? "font-mono text-[14px] text-muted-foreground tabular-nums"
            : "font-mono text-[14px] tabular-nums"
        }
      >
        {formatKg(value)}
        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
      </dd>
    </div>
  );
}
