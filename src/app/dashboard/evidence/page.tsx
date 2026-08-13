import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { EvidenceTable, type EvidenceRow } from "./evidence-table";
import { EVIDENCE } from "@/lib/data";

export const metadata: Metadata = { title: "Evidence" };

export default function EvidencePage() {
  const rows: EvidenceRow[] = EVIDENCE.map((item) => ({
    filename: item.filename,
    kind: item.kind,
    entity: item.entityId,
    uploadedBy: item.uploadedBy,
    uploadedAt: item.uploadedAt,
    sizeBytes: item.sizeBytes,
    checksum: item.checksum,
  })).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  return (
    <Page>
      <PageHeader
        title="Evidence"
        meta={`${EVIDENCE.length} files · every item is linked to the exact event it supports and carries a checksum`}
      />
      <EvidenceTable rows={rows} />
    </Page>
  );
}
