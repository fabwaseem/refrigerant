"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { SeverityBadge, StatusBadge } from "@/components/status-badge";
import { formatDateShort } from "@/lib/format";

export type ExceptionTableRow = {
  reference: string;
  exceptionType: string;
  severity: string;
  entity: string;
  description: string;
  detected: string;
  assignedTo: string;
  status: string;
  blocksLock: boolean;
};

export function ExceptionsTable({ rows }: { rows: ExceptionTableRow[] }) {
  const columns = useMemo<ColumnDef<ExceptionTableRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "Reference",
        meta: { exportLabel: "Exception reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">{row.original.reference}</span>
        ),
      },
      {
        accessorKey: "severity",
        header: "Severity",
        meta: { exportLabel: "Severity" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <SeverityBadge severity={row.original.severity} />
            {/* The operationally important fact, stated rather than inferred. */}
            {row.original.blocksLock ? (
              <span className="rounded bg-critical-muted px-1 py-px font-mono text-[9px] tracking-wide text-critical uppercase">
                blocks lock
              </span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "exceptionType",
        header: "Type",
        meta: { exportLabel: "Exception type" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "entity",
        header: "Affected",
        meta: { exportLabel: "Affected entity" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.entity}</span>
        ),
      },
      {
        accessorKey: "detected",
        header: "Detected",
        meta: { exportLabel: "Detected at" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatDateShort(row.original.detected)}
          </span>
        ),
      },
      {
        accessorKey: "assignedTo",
        header: "Assigned",
        meta: { exportLabel: "Assigned to" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.assignedTo}</span>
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
      exportName="exception-register"
      searchPlaceholder="Search exceptions, containers, references…"
      rowHref={(row) => `/dashboard/exceptions/${row.reference}`}
      facets={[
        { columnId: "severity", label: "Severity" },
        { columnId: "status", label: "Status" },
        { columnId: "exceptionType", label: "Type" },
      ]}
    />
  );
}
