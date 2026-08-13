import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Check, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  Field,
  FieldGrid,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { SeverityBadge, StatusBadge } from "@/components/status-badge";
import { AssignmentPanel, ResolutionPanel } from "./resolution-panel";
import { requireDashboardContext } from "@/server/context";
import { getAssignableUsers, getExceptionByReference } from "@/server/queries/periods";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/exceptions/[reference]">): Promise<Metadata> {
  const { reference } = await params;
  return { title: `Exception ${reference}` };
}

export default async function ExceptionDetailPage({
  params,
}: PageProps<"/dashboard/exceptions/[reference]">) {
  const { reference } = await params;
  const { activeProject, role } = await requireDashboardContext();

  const record = await getExceptionByReference(activeProject.id, reference);
  if (!record) notFound();

  const users = roleHasPermission(role, "exception.assign")
    ? await getAssignableUsers(activeProject.id)
    : [];

  const resolved = record.status === "resolved";
  const blocksLock =
    !resolved && (record.severity === "material" || record.severity === "blocking");

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/exceptions"
        backLabel="Exceptions"
        title={record.exceptionType}
        status={<StatusBadge status={humanise(record.status)} />}
        meta={
          <>
            {record.exceptionReference} · detected{" "}
            {formatDateTime(record.detectedAt.toISOString())}
          </>
        }
      />

      <div
        className={
          blocksLock
            ? "mb-4 flex items-start gap-3 rounded-xl border border-critical/30 bg-critical-muted px-4 py-3"
            : "mb-4 flex items-start gap-3 rounded-xl border bg-card px-4 py-3"
        }
      >
        {blocksLock ? (
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-critical" strokeWidth={1.5} />
        ) : (
          <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} />
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] font-medium">
            <SeverityBadge severity={humanise(record.severity)} />
            {blocksLock
              ? "This exception refuses a reporting-period lock while it stays open."
              : resolved
                ? "Resolved — this no longer affects the period."
                : "Recorded for the audit trail; it does not block a period lock."}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">{record.description}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {record.detail ? (
            <Panel title="Measurements" bodyClassName="p-0">
              <table className="w-full text-[13px]">
                <tbody>
                  {Object.entries(record.detail).map(([label, value]) => (
                    <tr key={label} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5 text-muted-foreground">{label}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[13px] tabular-nums">
                        {value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
                These are the figures as they stood when the exception was raised, with
                the tolerance that applied then. They are not recomputed — editing a
                tolerance today must not rewrite what was flagged yesterday.
              </p>
            </Panel>
          ) : null}

          <Panel title="Affected record" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Entity">{humanise(record.affectedEntityType)}</Field>
              <Field label="Label" mono>
                {record.affectedEntityLabel ?? "—"}
              </Field>
            </FieldGrid>

            {record.href ? (
              <Link
                href={record.href}
                className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium underline-offset-4 hover:underline"
              >
                Open the affected record
                <ArrowUpRight className="size-3.5" strokeWidth={1.5} />
              </Link>
            ) : (
              <p className="mt-4 text-[12px] text-muted-foreground">
                This exception is not attached to a single record.
              </p>
            )}
          </Panel>

          {resolved ? (
            <Panel title="Resolution" bodyClassName="p-5">
              <FieldGrid columns={2}>
                <Field label="Outcome">
                  {record.resolutionType ? humanise(record.resolutionType) : "—"}
                </Field>
                <Field label="Resolved by">{record.resolvedByName ?? "—"}</Field>
                <Field label="Resolved at" className="col-span-2">
                  {record.resolvedAt
                    ? formatDateTime(record.resolvedAt.toISOString())
                    : "—"}
                </Field>
              </FieldGrid>
              <p className="mt-4 border-t pt-4 text-[13px] leading-relaxed">
                {record.resolutionNote}
              </p>
            </Panel>
          ) : null}

          <Panel title="History" bodyClassName="p-0">
            {record.audit.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No recorded actions"
                  detail="Nothing has been done to this exception yet."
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
          {!resolved ? (
            <>
              <ResolutionPanel
                exceptionId={record.id}
                canResolve={roleHasPermission(role, "exception.resolve")}
                restrictedToJustification={
                  role === "facility_operator" || role === "laboratory"
                }
              />
              <AssignmentPanel
                exceptionId={record.id}
                assignedTo={record.assignedTo}
                users={users}
                canAssign={roleHasPermission(role, "exception.assign")}
              />
            </>
          ) : null}

          <Panel title="Record" bodyClassName="p-5">
            <FieldGrid columns={2}>
              <Field label="Reference" mono>
                {record.exceptionReference}
              </Field>
              <Field label="Severity">{humanise(record.severity)}</Field>
              <Field label="Status">{humanise(record.status)}</Field>
              <Field label="Assigned to">{record.assignedToName ?? "Unassigned"}</Field>
              <Field label="Detected" className="col-span-2">
                {formatDateTime(record.detectedAt.toISOString())}
              </Field>
            </FieldGrid>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
