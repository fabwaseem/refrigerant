import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  LinkButton,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { EvidenceList, fromEvidenceRow } from "@/components/dashboard/evidence-list";
import { ReviewPanel } from "./review-panel";
import { requireDashboardContext } from "@/server/context";
import { getRecoveryByReference } from "@/server/queries/recoveries";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/recoveries/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Recovery ${reference}` };
}

export default async function RecoveryDetailPage({
  params,
}: PageProps<"/dashboard/recoveries/[reference]">) {
  const { reference } = await params;
  const { activeProject, role } = await requireDashboardContext();

  const record = await getRecoveryByReference(activeProject.id, reference);
  if (!record) notFound();

  const { recovery, site, equipment, technician, container, refrigerant } = record;

  /* Which documents are mandatory is project configuration, not a constant
     (plan §3.7) — so the checklist is built from project_config. */
  const held = record.evidence.map((e) => e.documentType);
  const required = [
    {
      kind: "Equipment photo",
      slug: "equipment_photo",
      required: record.config?.requireEquipmentPhoto ?? true,
    },
    {
      kind: "Nameplate photo",
      slug: "nameplate_photo",
      required: record.config?.requireNameplatePhoto ?? true,
    },
    {
      kind: "Recovery setup photo",
      slug: "recovery_photo",
      required: false,
    },
  ];

  const timeline = [
    { at: recovery.createdAt, label: "Recovery created" },
    record.attestation
      ? { at: record.attestation.signedAt, label: `Declaration signed by ${record.attestation.signedByName}` }
      : null,
    recovery.submittedAt
      ? { at: recovery.submittedAt, label: `Submitted${record.submittedByName ? ` by ${record.submittedByName}` : ""}` }
      : null,
    recovery.reviewedAt
      ? {
          at: recovery.reviewedAt,
          label: recovery.status === "accepted" ? "Accepted and posted to the ledger" : "Returned to technician",
        }
      : null,
  ].filter((x): x is { at: Date; label: string } => Boolean(x));

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/recoveries"
        backLabel="Recoveries"
        title={`Recovery ${recovery.recoveryReference}`}
        status={<StatusBadge status={humanise(recovery.status)} />}
        meta={
          <>
            {formatDate(recovery.recoveryCompletedAt.toISOString())} ·{" "}
            {formatTime(recovery.recoveryCompletedAt.toISOString())} · {site?.name ?? "—"}
          </>
        }
        actions={
          container ? (
            <LinkButton
              href={`/dashboard/containers/${container.containerCode}`}
              variant="outline"
            >
              View container {container.containerCode}
            </LinkButton>
          ) : undefined
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Recovery" bodyClassName="p-5">
            <FieldGrid columns={3}>
              <Field label="Refrigerant" mono>
                {refrigerant?.refrigerantCode ?? "Not declared"}
              </Field>
              <Field label="Quantity recovered" mono>
                <Quantity value={Number(recovery.quantityRecovered)} precise />
              </Field>
              <Field label="Destination container" mono>
                {container ? (
                  <Link
                    href={`/dashboard/containers/${container.containerCode}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {container.containerCode}
                  </Link>
                ) : (
                  "—"
                )}
              </Field>
              <Field label="Technician">{technician?.fullName ?? "—"}</Field>
              <Field label="Activity">{humanise(recovery.activity)}</Field>
              <Field label="Reason">{recovery.serviceReason ?? "—"}</Field>
              <Field label="Provenance tier">{recovery.provenanceTier ?? "Not assigned"}</Field>
              <Field label="Reused onsite">{recovery.reuseConfirmation ? "No" : "Not declared"}</Field>
              <Field label="Ledger event" mono>
                {record.eventReference ? (
                  <Link
                    href={`/dashboard/movements/${record.eventReference}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {record.eventReference}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Not yet posted</span>
                )}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Source equipment" bodyClassName="p-5">
            <FieldGrid columns={3}>
              <Field label="Equipment ID" mono>
                {equipment?.equipmentReference ?? "—"}
              </Field>
              <Field label="Type">{equipment?.equipmentType ?? "—"}</Field>
              <Field label="Manufacturer">{equipment?.manufacturer ?? "—"}</Field>
              <Field label="Model" mono>
                {equipment?.model ?? "—"}
              </Field>
              <Field label="Serial" mono>
                {equipment?.serialNumber ?? "—"}
              </Field>
              <Field label="Nameplate charge" mono>
                {equipment?.nameplateCharge ? (
                  <Quantity value={Number(equipment.nameplateCharge)} precise />
                ) : (
                  "—"
                )}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Collection point" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Site">{site?.name ?? "—"}</Field>
              <Field label="Site reference" mono>
                {site?.siteReference ?? "—"}
              </Field>
              <Field label="Address" className="col-span-2">
                {site?.address ?? "—"}
              </Field>
              <Field label="Captured GPS" mono>
                {recovery.latitude && recovery.longitude ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-success" strokeWidth={1.5} />
                    {Number(recovery.latitude).toFixed(4)},{" "}
                    {Number(recovery.longitude).toFixed(4)}
                  </span>
                ) : (
                  <span className="text-warning">Not captured</span>
                )}
              </Field>
              <Field label="Site coordinates" mono>
                {site?.latitude && site?.longitude
                  ? `${Number(site.latitude).toFixed(4)}, ${Number(site.longitude).toFixed(4)}`
                  : "—"}
              </Field>
            </FieldGrid>
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <ReviewPanel
            recoveryId={recovery.id}
            status={recovery.status}
            canReview={roleHasPermission(role, "recovery.review")}
            canSubmit={roleHasPermission(role, "recovery.submit")}
          />

          <Panel title="Evidence" bodyClassName="p-4">
            <ul className="mb-4 space-y-2">
              {required.map((item) => {
                const present = held.includes(item.slug as never);
                return (
                  <li key={item.slug} className="flex items-center gap-2.5 text-[13px]">
                    {present ? (
                      <Check className="size-4 shrink-0 text-success" strokeWidth={2} />
                    ) : item.required ? (
                      <TriangleAlert className="size-4 shrink-0 text-warning" strokeWidth={1.75} />
                    ) : (
                      <span className="size-4 shrink-0 rounded-full border border-dashed" />
                    )}
                    <span className={present ? "" : "text-muted-foreground"}>{item.kind}</span>
                    {!item.required ? (
                      <span className="ml-auto text-[11px] text-muted-foreground">Optional</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <EvidenceList items={record.evidence.map(fromEvidenceRow)} />
          </Panel>

          <Panel title="Attestation" bodyClassName="p-5">
            {record.attestation ? (
              <>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  Declaration {record.attestation.declarationTextVersion}, version{" "}
                  {record.attestation.attestationVersion}.
                </p>
                <div className="mt-4 flex items-center gap-2.5 border-t pt-4">
                  <Check className="size-4 text-success" strokeWidth={2} />
                  <span className="text-[13px]">
                    Signed by {record.attestation.signedByName}
                    <span className="ml-2 text-muted-foreground">
                      {formatDateTime(record.attestation.signedAt.toISOString())}
                    </span>
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[13px] text-warning">
                Not yet signed — this recovery cannot be accepted.
              </p>
            )}
          </Panel>

          <Panel title="Activity" bodyClassName="p-0">
            <ol className="divide-y">
              {timeline.map((entry, i) => (
                <li key={i} className="flex items-baseline gap-3 px-4 py-2.5">
                  <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                    {formatDateTime(entry.at.toISOString())}
                  </span>
                  <span className="text-[13px]">{entry.label}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
