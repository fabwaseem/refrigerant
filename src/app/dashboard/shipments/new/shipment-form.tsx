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
import { createShipmentAction } from "../actions";
import { formatDate, formatKg } from "@/lib/format";

export type ShippableContainer = {
  id: string;
  code: string;
  containerType: string;
  balance: number;
};

export type FacilityOption = {
  id: string;
  name: string;
  country: string;
  permitReference: string | null;
  permitExpiry: string | null;
  technology: string | null;
};

export type TransporterOption = { id: string; name: string };

export function ShipmentForm({
  projectId,
  containers,
  facilities,
  transporters,
}: {
  projectId: string;
  containers: ShippableContainer[];
  facilities: FacilityOption[];
  transporters: TransporterOption[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [facilityId, setFacilityId] = useState("");
  const [transporterId, setTransporterId] = useState("");
  const [documentReference, setDocumentReference] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [saving, setSaving] = useState(false);

  const facility = facilities.find((f) => f.id === facilityId);
  const chosen = containers.filter((c) => selected.has(c.id));
  const total = chosen.reduce((sum, c) => sum + c.balance, 0);

  /* The permit is validated against the destruction date, not today — but a permit
     that has already lapsed cannot cover a shipment being sent now, so it is worth
     saying before the load leaves rather than at approval. */
  const permitLapsed =
    facility?.permitExpiry != null && new Date(facility.permitExpiry) < new Date();

  const canSave = chosen.length > 0 && Boolean(facilityId) && !saving;

  async function save() {
    setSaving(true);
    const result = await createShipmentAction({
      projectId,
      destinationFacilityId: facilityId,
      transporterOrganisationId: transporterId || undefined,
      containerIds: [...selected],
      transportDocumentReference: documentReference || undefined,
      vehicleReference: vehicle || undefined,
    });

    if (!result.ok) {
      setSaving(false);
      toast.error("Shipment not created", { description: result.error });
      return;
    }

    toast.success(result.message, {
      description: `${formatKg(total)} kg across ${chosen.length} ${chosen.length === 1 ? "container" : "containers"}. Dispatch it when the load leaves.`,
    });
    router.push(`/dashboard/shipments/${result.reference}`);
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="flex flex-col gap-4 lg:col-span-7">
        <Panel
          title="Containers"
          bodyClassName="p-0"
          action={
            <span className="text-[12px] text-muted-foreground">
              {chosen.length} selected
            </span>
          }
        >
          {containers.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted-foreground">
              No container is both holding material and available to ship. Containers
              already out on a shipment are excluded.
            </p>
          ) : (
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
          )}
        </Panel>

        <Panel title="Destination & transport" bodyClassName="p-4">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Destruction facility</Label>
              <Select
                value={facilityId || undefined}
                onValueChange={(v: string | null) => setFacilityId(v ?? "")}
              >
                <SelectTrigger className="h-9 w-full text-[13px]">
                  <SelectValue placeholder="Select the receiving facility" />
                </SelectTrigger>
                <SelectContent>
                  {facilities.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                      <span className="ml-2 text-muted-foreground">{f.country}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {facility ? (
              <FieldGrid columns={2} className="rounded-lg border bg-background p-3">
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
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-muted px-3 py-2 text-[12px] text-warning-foreground dark:text-warning">
                <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                This facility&rsquo;s permit has already expired. A destruction event
                dated after that expiry will be refused at approval.
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[12px]">Transporter</Label>
                <Select
                  value={transporterId || undefined}
                  onValueChange={(v: string | null) => setTransporterId(v ?? "")}
                >
                  <SelectTrigger className="h-9 w-full text-[13px]">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    {transporters.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vehicle" className="text-[12px]">
                  Vehicle reference
                </Label>
                <Input
                  id="vehicle"
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  className="h-9 font-mono text-[13px]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="transport-doc" className="text-[12px]">
                  Transport document reference
                </Label>
                <Input
                  id="transport-doc"
                  value={documentReference}
                  onChange={(e) => setDocumentReference(e.target.value)}
                  className="h-9 font-mono text-[13px]"
                />
                <p className="text-[11px] text-muted-foreground">
                  Can be added later, but it is required before the load may be
                  dispatched.
                </p>
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="lg:col-span-5">
        <div className="sticky top-20 flex flex-col gap-4">
          <Panel title="Load" bodyClassName="p-5">
            <dl className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[13px] text-muted-foreground">Containers</dt>
                <dd className="font-mono text-[14px] tabular-nums">{chosen.length}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[13px] text-muted-foreground">Net mass</dt>
                <dd className="font-mono text-[14px] tabular-nums">
                  {formatKg(total)}
                  <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                </dd>
              </div>
            </dl>

            <Button
              className="mt-5 h-10 w-full text-[13px]"
              disabled={!canSave}
              onClick={save}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
                  Creating shipment…
                </>
              ) : (
                "Create shipment"
              )}
            </Button>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Dispatch weights are taken from the ledger, not typed. What each container
              holds at loading is exactly what the ledger says it holds; the independent
              measurement that matters is taken at the far end.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
