import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { AuditTable, type AuditRow } from "./audit-table";
import { AUDIT_EVENTS } from "@/lib/data";

export const metadata: Metadata = { title: "Audit Log" };

export default function AuditPage() {
  const rows: AuditRow[] = AUDIT_EVENTS.map((event) => ({
    occurredAt: event.occurredAt,
    actor: event.actor,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    previousValue: event.previousValue ?? "",
    newValue: event.newValue ?? "",
    reason: event.reason ?? "",
    ipAddress: event.ipAddress,
  })).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  return (
    <Page>
      <PageHeader
        title="Audit log"
        meta="Append-only. Corrections retain the previous value, the author, the timestamp and the reason."
      />
      <AuditTable rows={rows} />
    </Page>
  );
}
