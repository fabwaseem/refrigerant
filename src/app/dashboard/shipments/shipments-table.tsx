"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { formatDateShort, formatKg } from "@/lib/format";

export type ShipmentRow = {
  reference: string;
  destination: string;
  transporter: string;
  containers: number;
  dispatched: number;
  received: number | null;
  variance: number | null;
  dispatchDate: string | null;
  status: string;
};

export function ShipmentsTable({ rows }: { rows: ShipmentRow[] }) {
  const columns = useMemo<ColumnDef<ShipmentRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "Shipment",
        meta: { exportLabel: "Shipment reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">{row.original.reference}</span>
        ),
      },
      {
        accessorKey: "destination",
        header: "Destination",
        meta: { exportLabel: "Destination facility" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "transporter",
        header: "Transporter",
        meta: { exportLabel: "Transporter" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.transporter}</span>
        ),
      },
      {
        accessorKey: "dispatchDate",
        header: "Dispatched",
        meta: { exportLabel: "Dispatch date" },
        cell: ({ row }) =>
          row.original.dispatchDate ? (
            <span className="text-muted-foreground">
              {formatDateShort(row.original.dispatchDate)}
            </span>
          ) : (
            <span className="text-muted-foreground/40">—</span>
          ),
      },
      {
        accessorKey: "containers",
        header: "Cyl.",
        meta: { align: "right", exportLabel: "Containers" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] tabular-nums">
            {row.original.containers}
          </span>
        ),
      },
      {
        accessorKey: "dispatched",
        header: "Dispatched",
        meta: { align: "right", exportLabel: "Dispatched (kg)" },
        cell: ({ row }) => (
          <Quantity value={row.original.dispatched} className="font-mono text-[12px]" />
        ),
      },
      {
        accessorKey: "received",
        header: "Received",
        meta: { align: "right", exportLabel: "Received (kg)" },
        cell: ({ row }) =>
          row.original.received == null ? (
            <span className="text-muted-foreground/40">—</span>
          ) : (
            <Quantity value={row.original.received} className="font-mono text-[12px]" />
          ),
      },
      {
        accessorKey: "variance",
        header: "Variance",
        meta: { align: "right", exportLabel: "Variance (kg)" },
        cell: ({ row }) =>
          row.original.variance == null ? (
            <span className="text-muted-foreground/40">—</span>
          ) : row.original.variance === 0 ? (
            <span className="font-mono text-[12px] text-success tabular-nums">0.0</span>
          ) : (
            <span className="font-mono text-[12px] text-warning tabular-nums">
              −{formatKg(Math.abs(row.original.variance))}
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
      exportName="shipment-register"
      searchPlaceholder="Search shipments, facilities, transporters…"
      rowHref={(row) => `/dashboard/shipments/${row.reference}`}
      facets={[
        { columnId: "status", label: "Status" },
        { columnId: "destination", label: "Destination" },
      ]}
    />
  );
}
