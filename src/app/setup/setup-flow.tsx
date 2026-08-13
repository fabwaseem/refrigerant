"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { createOrganisationAction, createProjectAction } from "../dashboard/admin-actions";
import { cn } from "@/lib/utils";

/**
 * Two steps, in the order the data depends on.
 *
 * A project needs a proponent, so the organisation must exist first. Presenting them
 * as one form would let someone fill in six project fields and then discover they
 * cannot submit any of it — the dependency is real, so the flow shows it.
 */
export function SetupFlow({ proponents }: { proponents: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const [orgId, setOrgId] = useState(proponents[0]?.id ?? "");
  const [orgName, setOrgName] = useState("");
  const [orgCountry, setOrgCountry] = useState("");

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [methodology, setMethodology] = useState("");
  const [version, setVersion] = useState("");
  const [country, setCountry] = useState("");

  const haveProponent = Boolean(orgId);

  const canCreateOrg = orgName.trim().length > 1 && orgCountry.trim().length > 0;
  const canCreateProject =
    haveProponent &&
    code.trim().length > 1 &&
    name.trim().length > 1 &&
    methodology.trim().length > 0 &&
    version.trim().length > 0 &&
    country.trim().length > 0;

  return (
    <div className="flex flex-col gap-4">
      {/* ---------------- Step 1 ---------------- */}
      <section
        className={cn(
          "rounded-xl border p-5",
          haveProponent ? "bg-card/50" : "bg-card",
        )}
      >
        <header className="mb-4 flex items-center gap-2.5">
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium",
              haveProponent
                ? "bg-success-muted text-success"
                : "bg-foreground text-background",
            )}
          >
            {haveProponent ? <Check className="size-3.5" strokeWidth={2.5} /> : "1"}
          </span>
          <h2 className="text-[15px] font-medium">Proponent organisation</h2>
        </header>

        {proponents.length > 0 ? (
          <div className="space-y-1.5">
            <Label className="text-[12px]">Use an existing organisation</Label>
            <Select value={orgId || undefined} onValueChange={(v: string | null) => setOrgId(v ?? "")}>
              <SelectTrigger className="h-9 w-full text-[13px]">
                <SelectValue placeholder="Select the accountable body" />
              </SelectTrigger>
              <SelectContent>
                {proponents.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <>
            <p className="mb-3 text-[13px] leading-relaxed text-muted-foreground">
              The body accountable for the project — the one whose name appears on the
              reporting. It has to exist before the project can point at it.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="org-name" className="text-[12px]">
                  Legal name
                </Label>
                <Input
                  id="org-name"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Meridian Climate Holdings"
                  className="h-9 text-[13px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="org-country" className="text-[12px]">
                  Country
                </Label>
                <Input
                  id="org-country"
                  value={orgCountry}
                  onChange={(e) => setOrgCountry(e.target.value)}
                  placeholder="AE"
                  className="h-9 text-[13px]"
                />
              </div>
            </div>

            <Button
              className="mt-4 h-9 gap-1.5 text-[13px]"
              disabled={!canCreateOrg || pending}
              onClick={() =>
                start(async () => {
                  const result = await createOrganisationAction({
                    legalName: orgName,
                    organisationType: "proponent",
                    country: orgCountry,
                  });
                  if (!result.ok) {
                    toast.error("Not created", { description: result.error });
                    return;
                  }
                  toast.success(result.message);
                  if (result.id) setOrgId(result.id);
                  router.refresh();
                })
              }
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
              ) : null}
              Create organisation
            </Button>
          </>
        )}
      </section>

      {/* ---------------- Step 2 ---------------- */}
      <section
        className={cn(
          "rounded-xl border p-5",
          haveProponent ? "bg-card" : "bg-card/40 opacity-60",
        )}
      >
        <header className="mb-4 flex items-center gap-2.5">
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium",
              haveProponent ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
            )}
          >
            2
          </span>
          <h2 className="text-[15px] font-medium">Project</h2>
        </header>

        <fieldset disabled={!haveProponent} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="code" className="text-[12px]">
                Project code
              </Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="UAE-RFG-001"
                className="h-9 font-mono text-[13px]"
              />
              <p className="text-[11px] text-muted-foreground">
                Appears in every reference this project generates.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name" className="text-[12px]">
                Project name
              </Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="UAE Refrigerant Recovery Pilot"
                className="h-9 text-[13px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="methodology" className="text-[12px]">
                Methodology
              </Label>
              <Input
                id="methodology"
                value={methodology}
                onChange={(e) => setMethodology(e.target.value)}
                placeholder="Isometric HFC & ODS Destruction"
                className="h-9 text-[13px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="version" className="text-[12px]">
                Methodology version
              </Label>
              <Input
                id="version"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0"
                className="h-9 font-mono text-[13px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="country" className="text-[12px]">
                Country
              </Label>
              <Input
                id="country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="AE"
                className="h-9 text-[13px]"
              />
            </div>
          </div>

          <Button
            className="mt-1 h-10 w-full gap-1.5 text-[13px]"
            disabled={!canCreateProject || pending}
            onClick={() =>
              start(async () => {
                const result = await createProjectAction({
                  projectCode: code,
                  projectName: name,
                  proponentOrganisationId: orgId,
                  methodology,
                  methodologyVersion: version,
                  country,
                });
                if (!result.ok) {
                  toast.error("Not created", { description: result.error });
                  return;
                }
                toast.success(result.message);
                /* Straight into the dashboard: the membership created alongside the
                   project is what the layout was waiting for. */
                router.replace("/dashboard");
                router.refresh();
              })
            }
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <ArrowRight className="size-4" strokeWidth={1.5} />
            )}
            Create project and continue
          </Button>
        </fieldset>
      </section>
    </div>
  );
}
