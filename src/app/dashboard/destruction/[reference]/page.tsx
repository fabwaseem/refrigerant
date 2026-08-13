import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Flame } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  EmptyState,
  LinkButton,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { EvidenceList, fromEvidenceRow } from "@/components/dashboard/evidence-list";
import { ApprovalPanel, CertificatePanel } from "./destruction-actions";
import { requireDashboardContext } from "@/server/context";
import { getDestructionByReference } from "@/server/queries/destruction";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate, formatDateTime, formatKg } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/destruction/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Destruction ${reference}` };
}

export default async function DestructionDetailPage({
  params,
}: PageProps<"/dashboard/destruction/[reference]">) {
  const { reference } = await params;
  const { activeProject, role } = await requireDashboardContext();

  const record = await getDestructionByReference(activeProject.id, reference);
  if (!record) notFound();

  const permitValid =
    record.facility?.permitExpiry != null &&
    new Date(record.facility.permitExpiry) >= record.destructionDate;

  /* The same four gates the service enforces, restated so the operator can see what
     is missing rather than discovering it by pressing the button. */
  const blockers: string[] = [];
  if (!record.certificateReference) blockers.push("No certificate reference recorded.");
  if (record.evidence.length === 0) blockers.push("The certificate is not attached as evidence.");
  if (!record.analysis) blockers.push("No accepted laboratory analysis is linked.");
  else if (record.analysis.resultStatus !== "accepted") {
    blockers.push(`The linked analysis is "${humanise(record.analysis.resultStatus)}", not accepted.`);
  }
  if (!permitValid) {
    blockers.push("The facility's permit was not valid on the destruction date.");
  }
  if (!record.facility?.dre) blockers.push("The facility has no recorded destruction efficiency.");
  if (record.destroyed <= 0) blockers.push("Nothing has been recorded as destroyed.");

  const eligiblePercent =
    record.feed > 0 ? (record.eligible / record.feed) * 100 : 0;
  const destroyedPercent =
    record.eligible > 0 ? (record.destroyed / record.eligible) * 100 : 0;

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/destruction"
        backLabel="Destruction"
        title={`Destruction ${record.destructionReference}`}
        status={<StatusBadge status={humanise(record.status)} />}
        actions={
          /* The verifier's entry point (workflow W10) — one click from a batch to
             every recovery that fed it. */
          <LinkButton
            href={`/dashboard/chain-of-custody?batch=${record.destructionReference}`}
            variant="outline"
          >
            <ArrowUpRight className="size-3.5" strokeWidth={1.5} />
            View chain of custody
          </LinkButton>
        }
        meta={
          <>
            {record.facility?.facilityName ?? "—"} ·{" "}
            {formatDate(record.destructionDate.toISOString())}
            {record.batchReference ? ` · batch ${record.batchReference}` : ""}
          </>
        }
      />

      {/* ---------------- Feed → eligible → destroyed ---------------- */}
      <div className="mb-4 grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
        <Metric
          label="Fed to destruction"
          value={record.feed}
          detail={`${record.fed.length} ${record.fed.length === 1 ? "container" : "containers"}`}
        />
        <Metric
          label="Eligible"
          value={record.eligible}
          detail={
            record.analysis
              ? `${eligiblePercent.toFixed(1)}% of feed · ${record.analysis.sampleReference}`
              : "No analysis linked"
          }
        />
        <Metric
          label="Destroyed"
          value={record.destroyed}
          detail={
            record.destroyed > 0
              ? `${destroyedPercent.toFixed(1)}% of eligible`
              : "Awaiting certificate"
          }
          emphasis
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Panel title="Containers consumed" bodyClassName="p-0">
            {record.fed.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No feed lines"
                  detail="No ledger lines are recorded against this destruction event."
                />
              </div>
            ) : (
              <>
                <ul className="divide-y">
                  {record.fed.map((line) => (
                    <li
                      key={line.code}
                      className="flex items-center justify-between gap-4 px-4 py-3"
                    >
                      <span className="min-w-0">
                        <Link
                          href={`/dashboard/containers/${line.code}`}
                          className="font-mono text-[13px] font-medium underline-offset-4 hover:underline"
                        >
                          {line.code}
                        </Link>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {line.eventReference}
                        </span>
                      </span>
                      <Quantity
                        value={line.quantity}
                        precise
                        className="font-mono text-[14px]"
                      />
                    </li>
                  ))}
                </ul>
                <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
                  Read from the movement ledger itself, not from a separate list — so
                  what is shown here is what was actually posted.
                </p>
              </>
            )}
          </Panel>

          {record.analysis ? (
            <Panel
              title="Eligibility basis"
              bodyClassName="p-5"
              action={
                <Link
                  href={`/dashboard/samples/${record.analysis.sampleReference}`}
                  className="font-mono text-[12px] text-muted-foreground underline-offset-4 hover:underline"
                >
                  {record.analysis.sampleReference}
                </Link>
              }
            >
              <ul className="space-y-3">
                {record.analysis.components.map((component) => (
                  <li key={component.speciesCode}>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-mono text-[13px]">
                        {component.speciesCode}
                        <span className="ml-2 text-[11px] text-muted-foreground">
                          {component.gwp == null
                            ? "unidentified · not creditable"
                            : `GWP ${component.gwp.toLocaleString("en-GB")}${component.eligible ? "" : " · ineligible"}`}
                        </span>
                      </span>
                      <span className="font-mono text-[13px] tabular-nums">
                        {component.concentrationPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className={
                          component.eligible
                            ? "h-full rounded-full bg-foreground/35"
                            : "h-full rounded-full bg-muted-foreground/25"
                        }
                        style={{ width: `${component.concentrationPercent}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>

              <FieldGrid columns={2} className="mt-5 border-t pt-4">
                <Field label="Effective GWP" mono>
                  {Number(record.analysis.effectiveGwp ?? 0).toLocaleString("en-GB")}
                </Field>
                <Field label="Eligible mass" mono>
                  {Number(record.analysis.eligibleMassPercent ?? 0).toFixed(1)}%
                </Field>
              </FieldGrid>
            </Panel>
          ) : (
            <Panel title="Eligibility basis" bodyClassName="p-5">
              <EmptyState
                title="No analysis linked"
                detail="Without an accepted laboratory analysis the eligible mass is zero, and this event cannot be approved."
              />
            </Panel>
          )}

          <Panel title="Audit trail" bodyClassName="p-0">
            {record.audit.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No recorded events"
                  detail="Nothing has been recorded against this destruction event yet."
                />
              </div>
            ) : (
              <ul className="divide-y">
                {record.audit.map((event) => (
                  <li key={event.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(event.occurredAt.toISOString())}
                      </span>
                      <span className="text-[13px] font-medium">{event.actorLabel}</span>
                      <span className="font-mono text-[12px] text-muted-foreground">
                        {event.action}
                      </span>
                    </div>
                    {event.reason ? (
                      <p className="mt-1 text-[12px] text-muted-foreground">
                        {event.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {record.status === "draft" || record.status === "pending_certificate" ? (
            roleHasPermission(role, "destruction.create") ? (
              <CertificatePanel
                destructionId={record.id}
                eligible={record.eligible}
                destroyed={record.destroyed}
                certificateReference={record.certificateReference}
                residual={record.residual}
              />
            ) : null
          ) : null}

          <ApprovalPanel
            destructionId={record.id}
            status={record.status}
            canApprove={roleHasPermission(role, "destruction.approve")}
            canLock={roleHasPermission(role, "destruction.lock")}
            blockers={blockers}
          />

          <Panel title="Facility" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Name" className="col-span-2">
                {record.facility?.facilityName ?? "—"}
              </Field>
              <Field label="Permit" mono>
                {record.facility?.permitReference ?? "—"}
              </Field>
              <Field label="Permit expiry">
                {record.facility?.permitExpiry
                  ? formatDate(record.facility.permitExpiry)
                  : "—"}
              </Field>
              <Field label="Technology" className="col-span-2">
                {record.facility?.destructionTechnology ?? "—"}
              </Field>
              <Field label="DRE" mono>
                {record.facility?.dre ? `${Number(record.facility.dre)}%` : "Not recorded"}
              </Field>
              <Field label="Validation">
                {record.facility?.validationStatus ?? "—"}
              </Field>
            </FieldGrid>
            <p className="mt-4 flex items-start gap-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              <Flame className="mt-px size-3 shrink-0" strokeWidth={1.5} />
              The permit is validated against the destruction date, not against today. A
              permit that lapsed since does not invalidate a batch destroyed while it
              was current.
            </p>
          </Panel>

          <Panel title="Record" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Reference" mono>
                {record.destructionReference}
              </Field>
              <Field label="Batch" mono>
                {record.batchReference ?? "—"}
              </Field>
              <Field label="Certificate" mono className="col-span-2">
                {record.certificateReference ?? "Not recorded"}
              </Field>
              <Field label="Residual" mono>
                {formatKg(record.residual, true)} kg
              </Field>
              <Field label="Shipment">
                {record.shipmentReference ? (
                  <Link
                    href={`/dashboard/shipments/${record.shipmentReference}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {record.shipmentReference}
                  </Link>
                ) : (
                  "—"
                )}
              </Field>
              {record.approvedAt ? (
                <Field label="Approved" className="col-span-2">
                  {formatDateTime(record.approvedAt.toISOString())}
                  {record.approvedByName ? ` · ${record.approvedByName}` : ""}
                </Field>
              ) : null}
            </FieldGrid>
          </Panel>

          <Panel title="Evidence" bodyClassName="p-4">
            <EvidenceList items={record.evidence.map(fromEvidenceRow)} />
          </Panel>
        </div>
      </div>
    </Page>
  );
}

function Metric({
  label,
  value,
  detail,
  emphasis,
}: {
  label: string;
  value: number;
  detail: string;
  emphasis?: boolean;
}) {
  return (
    <div className="bg-card px-4 py-4">
      <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={
          emphasis
            ? "mt-2 font-mono text-[26px] leading-none font-medium tracking-tight tabular-nums"
            : "mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums"
        }
      >
        {formatKg(value)}
        <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">kg</span>
      </p>
      <p className="mt-2 text-[11px] text-muted-foreground">{detail}</p>
    </div>
  );
}
