"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";

export type ContainerRow = {
  code: string;
  containerType: string;
  location: string;
  refrigerant: string;
  balance: number;
  capacity: number;
  status: string;
  labConfirmed: boolean;
};

export function ContainersTable({ rows }: { rows: ContainerRow[] }) {
  const columns = useMemo<ColumnDef<ContainerRow, unknown>[]>(
    () => [
      {
        accessorKey: "code",
        header: "Container",
        meta: { exportLabel: "Container" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">{row.original.code}</span>
        ),
      },
      {
        accessorKey: "containerType",
        header: "Type",
        meta: { exportLabel: "Type" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "location",
        header: "Location",
        meta: { exportLabel: "Current location" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.location}</span>
        ),
      },
      {
        accessorKey: "refrigerant",
        header: "Contents",
        meta: { exportLabel: "Refrigerant" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-[12px]">{row.original.refrigerant}</span>
            {!row.original.labConfirmed && row.original.balance > 0 ? (
              <span className="rounded bg-muted px-1 py-px font-mono text-[9px] tracking-wide text-muted-foreground uppercase">
                declared
              </span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "balance",
        header: "Balance",
        meta: { align: "right", exportLabel: "Balance (kg)" },
        cell: ({ row }) => (
          <Quantity value={row.original.balance} className="font-mono text-[12px]" />
        ),
      },
      {
        accessorKey: "capacity",
        header: "Capacity",
        meta: { align: "right", exportLabel: "Capacity (kg)" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
            {row.original.capacity}
          </span>
        ),
      },
      {
        id: "fill",
        header: "Fill",
        enableSorting: false,
        cell: ({ row }) => {
          const pct = Math.min(
            (row.original.balance / row.original.capacity) * 100,
            100,
          );
          return (
            <span className="flex w-24 items-center gap-2">
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-foreground/40"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="w-8 text-right font-mono text-[10px] text-muted-foreground tabular-nums">
                {pct.toFixed(0)}%
              </span>
            </span>
          );
        },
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
      exportName="container-register"
      searchPlaceholder="Search or scan a container code…"
      rowHref={(row) => `/dashboard/containers/${row.code}`}
      facets={[
        { columnId: "status", label: "Status" },
        { columnId: "containerType", label: "Type" },
        { columnId: "location", label: "Location" },
      ]}
    />
  );
}
