"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { formatDateShort } from "@/lib/format";

export type DestructionRow = {
  reference: string;
  facility: string;
  batch: string;
  date: string;
  feed: number;
  eligible: number;
  destroyed: number;
  status: string;
  certificate: string;
};

export function DestructionsTable({ rows }: { rows: DestructionRow[] }) {
  const columns = useMemo<ColumnDef<DestructionRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "Event",
        meta: { exportLabel: "Destruction reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">{row.original.reference}</span>
        ),
      },
      {
        accessorKey: "date",
        header: "Date",
        meta: { exportLabel: "Destruction date" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatDateShort(row.original.date)}
          </span>
        ),
      },
      {
        accessorKey: "facility",
        header: "Facility",
        meta: { exportLabel: "Facility" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "batch",
        header: "Batch",
        meta: { exportLabel: "Batch reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">
            {row.original.batch}
          </span>
        ),
      },
      /* Feed, eligible and destroyed always travel together — "destroyed" alone is
         the most misreadable number in the product. */
      {
        accessorKey: "feed",
        header: "Feed",
        meta: { align: "right", exportLabel: "Feed (kg)" },
        cell: ({ row }) => (
          <Quantity value={row.original.feed} className="font-mono text-[12px]" />
        ),
      },
      {
        accessorKey: "eligible",
        header: "Eligible",
        meta: { align: "right", exportLabel: "Eligible (kg)" },
        cell: ({ row }) => (
          <Quantity
            value={row.original.eligible}
            className="font-mono text-[12px] text-muted-foreground"
          />
        ),
      },
      {
        accessorKey: "destroyed",
        header: "Destroyed",
        meta: { align: "right", exportLabel: "Destroyed (kg)" },
        cell: ({ row }) =>
          row.original.destroyed > 0 ? (
            <Quantity
              value={row.original.destroyed}
              className="font-mono text-[12px] font-medium"
            />
          ) : (
            <span className="text-muted-foreground/40">—</span>
          ),
      },
      {
        accessorKey: "certificate",
        header: "Certificate",
        meta: { exportLabel: "Certificate" },
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">
            {row.original.certificate}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        meta: { exportLabel: "Status" },
        filterFn: arrIncludes,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      exportName="destruction-register"
      searchPlaceholder="Search destruction events, batches, certificates…"
      rowHref={(row) => `/dashboard/destruction/${row.reference}`}
      facets={[
        { columnId: "status", label: "Status" },
        { columnId: "facility", label: "Facility" },
      ]}
    />
  );
}
