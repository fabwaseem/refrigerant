import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { RecoveriesTable, type RecoveryRow } from "./recoveries-table";
import {
  EXCEPTIONS,
  RECOVERIES,
  containerById,
  evidenceFor,
  siteName,
  technicianName,
  TOTAL_RECOVERED,
} from "@/lib/data";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Recoveries" };

const REQUIRED_EVIDENCE = ["Equipment photo", "Nameplate photo"];

export default function RecoveriesPage() {
  const openExceptionRefs = new Set(
    EXCEPTIONS.filter((e) => e.status !== "Resolved" && e.entityType === "Recovery").map(
      (e) => e.entityId,
    ),
  );

  const rows: RecoveryRow[] = RECOVERIES.map((r) => {
    const held = evidenceFor(r.reference).map((e) => e.kind);
    return {
      reference: r.reference,
      date: r.recoveredAt,
      site: siteName(r.collectionPointId),
      technician: technicianName(r.technicianId),
      refrigerant: r.refrigerant,
      quantity: r.quantity,
      container: containerById.get(r.containerId)?.code ?? "—",
      status: r.status,
      evidenceComplete: REQUIRED_EVIDENCE.every((kind) =>
        held.includes(kind as never),
      ),
      hasException: openExceptionRefs.has(r.reference),
    };
  }).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Page>
      <PageHeader
        title="Recoveries"
        meta={
          <>
            {RECOVERIES.length} events · {formatKg(TOTAL_RECOVERED)} kg recovered in
            the current reporting period
          </>
        }
        actions={
          <LinkButton href="/dashboard/recoveries/new">
            <Plus className="size-3.5" strokeWidth={1.75} />
            New recovery
          </LinkButton>
        }
      />
      <RecoveriesTable rows={rows} />
    </Page>
  );
}
