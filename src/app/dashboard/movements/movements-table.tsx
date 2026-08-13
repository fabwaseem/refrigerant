"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { formatDateShort } from "@/lib/format";

export type MovementRow = {
  reference: string;
  movementType: string;
  date: string;
  sources: string;
  destination: string;
  quantity: number;
  loss: number;
  operator: string;
  status: string;
};

export function MovementsTable({ rows }: { rows: MovementRow[] }) {
  const columns = useMemo<ColumnDef<MovementRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "ID",
        meta: { exportLabel: "Movement ID" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">
            {row.original.reference}
          </span>
        ),
      },
      {
        accessorKey: "date",
        header: "Date",
        meta: { exportLabel: "Date" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatDateShort(row.original.date)}
          </span>
        ),
      },
      {
        accessorKey: "movementType",
        header: "Type",
        meta: { exportLabel: "Movement type" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "sources",
        header: "From",
        meta: { exportLabel: "Source containers" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.sources}</span>
        ),
      },
      {
        accessorKey: "destination",
        header: "To",
        meta: { exportLabel: "Destination" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.destination}</span>
        ),
      },
      {
        accessorKey: "quantity",
        header: "Quantity",
        meta: { align: "right", exportLabel: "Quantity (kg)" },
        cell: ({ row }) => (
          <Quantity value={row.original.quantity} className="font-mono text-[12px]" />
        ),
      },
      {
        accessorKey: "loss",
        header: "Loss",
        meta: { align: "right", exportLabel: "Recorded loss (kg)" },
        cell: ({ row }) =>
          row.original.loss > 0 ? (
            <span className="font-mono text-[12px] text-warning tabular-nums">
              {row.original.loss.toFixed(1)}
            </span>
          ) : (
            <span className="text-muted-foreground/40">—</span>
          ),
      },
      {
        accessorKey: "operator",
        header: "Operator",
        meta: { exportLabel: "Operator" },
        filterFn: arrIncludes,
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
      exportName="transfer-history"
      searchPlaceholder="Search movements, containers, operators…"
      rowHref={(row) => `/dashboard/movements/${row.reference}`}
      facets={[
        { columnId: "movementType", label: "Type" },
        { columnId: "operator", label: "Operator" },
      ]}
    />
  );
}
