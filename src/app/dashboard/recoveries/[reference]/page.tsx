import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin, TriangleAlert, FileDown } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  LinkButton,
} from "@/components/dashboard/page-shell";
import { StatusBadge, SeverityBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { EvidenceList } from "@/components/dashboard/evidence-list";
import {
  EXCEPTIONS,
  RECOVERIES,
  TECHNICIANS,
  containerById,
  equipmentById,
  evidenceFor,
  siteName,
  COLLECTION_POINTS,
  PROJECT,
} from "@/lib/data";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";

export async function generateStaticParams() {
  return RECOVERIES.map((r) => ({ reference: r.reference }));
}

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
  const recovery = RECOVERIES.find((r) => r.reference === reference);
  if (!recovery) notFound();

  const equipment = equipmentById.get(recovery.equipmentId)!;
  const container = containerById.get(recovery.containerId)!;
  const site = COLLECTION_POINTS.find((c) => c.id === recovery.collectionPointId)!;
  const technician = TECHNICIANS.find((t) => t.id === recovery.technicianId)!;
  const evidence = evidenceFor(recovery.reference);
  const exceptions = EXCEPTIONS.filter((e) => e.entityId === recovery.reference);

  const heldKinds = evidence.map((e) => e.kind);
  const requiredEvidence = [
    { kind: "Equipment photo", required: true },
    { kind: "Nameplate photo", required: true },
    { kind: "Technician attestation", required: true },
    { kind: "GPS record", required: true },
    { kind: "Recovery setup photo", required: false },
  ];

  const timeline = [
    { at: recovery.recoveredAt, label: `Recovery created by ${technician.name}` },
    recovery.attestationSignedAt
      ? { at: recovery.attestationSignedAt, label: "Technician attestation signed" }
      : null,
    recovery.status !== "Draft"
      ? { at: recovery.attestationSignedAt ?? recovery.recoveredAt, label: "Submitted for review" }
      : null,
    recovery.status === "Accepted"
      ? { at: recovery.recoveredAt, label: "Accepted by project manager" }
      : null,
    recovery.status === "Under Review"
      ? { at: recovery.recoveredAt, label: "Held for review — evidence incomplete" }
      : null,
  ].filter((x): x is { at: string; label: string } => Boolean(x));

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/recoveries"
        backLabel="Recoveries"
        title={`Recovery ${recovery.reference}`}
        status={<StatusBadge status={recovery.status} />}
        meta={
          <>
            {formatDate(recovery.recoveredAt)} · {formatTime(recovery.recoveredAt)} ·{" "}
            {site.name}
          </>
        }
        actions={
          <>
            <LinkButton
              href={`/dashboard/containers/${container.code}`}
              variant="outline"
            >
              View container {container.code}
            </LinkButton>
            <LinkButton href="/dashboard/reports" variant="outline">
              <FileDown className="size-3.5" strokeWidth={1.5} />
              Export record
            </LinkButton>
          </>
        }
      />

      {exceptions.length > 0 ? (
        <div className="mb-4 space-y-2">
          {exceptions.map((exception) => (
            <Link
              key={exception.id}
              href={`/dashboard/exceptions/${exception.reference}`}
              className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-muted px-4 py-3 transition-colors hover:bg-warning-muted/70"
            >
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0 text-warning"
                strokeWidth={1.5}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-medium">
                    {exception.exceptionType}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {exception.reference}
                  </span>
                  <SeverityBadge severity={exception.severity} />
                </span>
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {exception.description}
                </span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* ---------------- Left: the record ---------------- */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Recovery" bodyClassName="p-5">
            <FieldGrid columns={3}>
              <Field label="Refrigerant" mono>
                {recovery.refrigerant}
              </Field>
              <Field label="Quantity recovered" mono>
                <Quantity value={recovery.quantity} precise />
              </Field>
              <Field label="Destination container" mono>
                <Link
                  href={`/dashboard/containers/${container.code}`}
                  className="underline-offset-4 hover:underline"
                >
                  {container.code}
                </Link>
              </Field>
              <Field label="Technician">{technician.name}</Field>
              <Field label="Activity">{recovery.activity}</Field>
              <Field label="Reason">{recovery.reason}</Field>
              <Field label="Provenance tier">{recovery.provenanceTier}</Field>
              <Field label="Reused onsite">
                {recovery.reusedOnsite ? "Yes" : "No"}
              </Field>
              <Field label="Methodology">
                {PROJECT.methodology} v{PROJECT.methodologyVersion}
              </Field>
            </FieldGrid>
          </Panel>

          <Panel title="Source equipment" bodyClassName="p-5">
            <FieldGrid columns={3}>
              <Field label="Equipment ID" mono>
                {equipment.reference}
              </Field>
              <Field label="Type">{equipment.equipmentType}</Field>
              <Field label="Manufacturer">{equipment.manufacturer}</Field>
              <Field label="Model" mono>
                {equipment.model}
              </Field>
              <Field label="Serial" mono>
                {equipment.serial}
              </Field>
              <Field label="Nameplate gas" mono>
                {equipment.nameplateRefrigerant}
              </Field>
              <Field label="Nameplate charge" mono>
                <Quantity value={equipment.nameplateCharge} precise />
              </Field>
              <Field label="Recovered vs nameplate" mono>
                {((recovery.quantity / equipment.nameplateCharge) * 100).toFixed(1)}%
              </Field>
              <Field label="Equipment status">{equipment.status}</Field>
            </FieldGrid>
          </Panel>

          <Panel title="Collection point" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Site">
                <Link
                  href="/dashboard/locations"
                  className="underline-offset-4 hover:underline"
                >
                  {siteName(recovery.collectionPointId)}
                </Link>
              </Field>
              <Field label="Site reference" mono>
                {site.reference}
              </Field>
              <Field label="Address" className="col-span-2">
                {site.address}
              </Field>
              <Field label="Captured GPS" mono>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-3.5 text-success" strokeWidth={1.5} />
                  {recovery.lat.toFixed(4)}, {recovery.lng.toFixed(4)}
                </span>
              </Field>
              <Field label="Site coordinates" mono>
                {site.lat.toFixed(4)}, {site.lng.toFixed(4)}
              </Field>
            </FieldGrid>
          </Panel>
        </div>

        {/* ---------------- Right: proof ---------------- */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Evidence" bodyClassName="p-4">
            <ul className="mb-4 space-y-2">
              {requiredEvidence.map((item) => {
                const held = heldKinds.includes(item.kind as never);
                return (
                  <li
                    key={item.kind}
                    className="flex items-center gap-2.5 text-[13px]"
                  >
                    {held ? (
                      <Check className="size-4 shrink-0 text-success" strokeWidth={2} />
                    ) : item.required ? (
                      <TriangleAlert
                        className="size-4 shrink-0 text-warning"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <span className="size-4 shrink-0 rounded-full border border-dashed" />
                    )}
                    <span className={held ? "" : "text-muted-foreground"}>
                      {item.kind}
                    </span>
                    {!item.required ? (
                      <span className="ml-auto text-[11px] text-muted-foreground">
                        Optional
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <EvidenceList items={evidence} />
          </Panel>

          <Panel title="Attestation" bodyClassName="p-5">
            {recovery.attestationSignedAt ? (
              <>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  “I confirm that the information recorded for this recovery is
                  accurate, that the refrigerant was recovered from the equipment
                  identified, and that it has not been reused or sold.”
                </p>
                <div className="mt-4 flex items-center gap-2.5 border-t pt-4">
                  <Check className="size-4 text-success" strokeWidth={2} />
                  <span className="text-[13px]">
                    Signed by {technician.name}
                    <span className="ml-2 text-muted-foreground">
                      {formatDateTime(recovery.attestationSignedAt)}
                    </span>
                  </span>
                </div>
                <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                  Licence {technician.licence} · expires{" "}
                  {formatDate(technician.licenceExpiry)}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-warning">
                Attestation not yet signed — this recovery cannot be accepted.
              </p>
            )}
          </Panel>

          <Panel title="Activity" bodyClassName="p-0">
            <ol className="divide-y">
              {timeline.map((entry, i) => (
                <li key={i} className="flex items-baseline gap-3 px-4 py-2.5">
                  <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                    {formatTime(entry.at)}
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
