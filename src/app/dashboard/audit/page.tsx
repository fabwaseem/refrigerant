import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { AuditTable, type AuditRow } from "./audit-table";
import { requireDashboardContext } from "@/server/context";
import { listAudit } from "@/server/queries/admin";

export const metadata: Metadata = { title: "Audit Log" };

/** Serialises a jsonb column for the table without dumping raw JSON at the reader. */
function summarise(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value);

  return Object.entries(value as Record<string, unknown>)
    .map(([key, v]) => `${key}: ${v === null ? "—" : String(v)}`)
    .join(", ");
}

/** Live data — REQ-70. Append-only, enforced by a database trigger. */
export default async function AuditPage() {
  const { activeProject } = await requireDashboardContext();
  const events = await listAudit(activeProject.id);

  const rows: AuditRow[] = events.map((event) => ({
    occurredAt: event.occurredAt.toISOString(),
    actor: event.actorLabel,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    previousValue: summarise(event.previousValue),
    newValue: summarise(event.newValue),
    reason: event.reason ?? "",
    ipAddress: event.ipAddress ?? "",
  }));

  return (
    <Page>
      <PageHeader
        title="Audit log"
        meta={
          events.length === 0
            ? "No recorded actions yet"
            : `${events.length} most recent actions on ${activeProject.projectCode}`
        }
      />
      <AuditTable rows={rows} />
    </Page>
  );
}
