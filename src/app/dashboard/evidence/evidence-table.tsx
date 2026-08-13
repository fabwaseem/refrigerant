"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { formatDateTime } from "@/lib/format";

export type EvidenceRow = {
  filename: string;
  kind: string;
  entity: string;
  uploadedBy: string;
  uploadedAt: string;
  sizeBytes: number;
  checksum: string;
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EvidenceTable({ rows }: { rows: EvidenceRow[] }) {
  const columns = useMemo<ColumnDef<EvidenceRow, unknown>[]>(
    () => [
      {
        accessorKey: "kind",
        header: "Document type",
        meta: { exportLabel: "Document type" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "entity",
        header: "Linked record",
        meta: { exportLabel: "Linked record" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.entity}</span>
        ),
      },
      {
        accessorKey: "filename",
        header: "Filename",
        meta: { exportLabel: "Filename" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] text-muted-foreground">
            {row.original.filename}
          </span>
        ),
      },
      {
        accessorKey: "uploadedBy",
        header: "Uploaded by",
        meta: { exportLabel: "Uploaded by" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "uploadedAt",
        header: "Uploaded",
        meta: { exportLabel: "Uploaded at" },
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {formatDateTime(row.original.uploadedAt)}
          </span>
        ),
      },
      {
        accessorKey: "sizeBytes",
        header: "Size",
        meta: { align: "right", exportLabel: "Size (bytes)" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
            {formatBytes(row.original.sizeBytes)}
          </span>
        ),
      },
      {
        accessorKey: "checksum",
        header: "Checksum",
        meta: { exportLabel: "Checksum" },
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">
            {row.original.checksum.slice(0, 12)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      exportName="evidence-index"
      searchPlaceholder="Search filenames, records, uploaders…"
      facets={[
        { columnId: "kind", label: "Type" },
        { columnId: "uploadedBy", label: "Uploader" },
      ]}
      pageSize={20}
    />
  );
}
