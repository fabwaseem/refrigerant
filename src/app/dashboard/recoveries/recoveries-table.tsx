"use client";

import { useMemo } from "react";
import { Paperclip, TriangleAlert } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { formatDateShort } from "@/lib/format";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type RecoveryRow = {
  reference: string;
  date: string;
  site: string;
  technician: string;
  refrigerant: string;
  quantity: number;
  container: string;
  status: string;
  evidenceComplete: boolean;
  hasException: boolean;
};

export function RecoveriesTable({ rows }: { rows: RecoveryRow[] }) {
  const columns = useMemo<ColumnDef<RecoveryRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "ID",
        meta: { exportLabel: "Recovery ID" },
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
        accessorKey: "site",
        header: "Location",
        meta: { exportLabel: "Collection point" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "technician",
        header: "Technician",
        meta: { exportLabel: "Technician" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "refrigerant",
        header: "Gas",
        meta: { exportLabel: "Refrigerant" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.refrigerant}</span>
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
        accessorKey: "container",
        header: "Container",
        meta: { exportLabel: "Destination container" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.container}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        meta: { exportLabel: "Status" },
        filterFn: arrIncludes,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "flags",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex items-center justify-end gap-1.5">
            {!row.original.evidenceComplete ? (
              <Tooltip>
                <TooltipTrigger
                  render={<button type="button" className="flex text-warning" />}
                >
                  <Paperclip className="size-3.5" strokeWidth={1.5} />
                </TooltipTrigger>
                <TooltipContent>Missing required evidence</TooltipContent>
              </Tooltip>
            ) : null}
            {row.original.hasException ? (
              <Tooltip>
                <TooltipTrigger
                  render={<button type="button" className="flex text-critical" />}
                >
                  <TriangleAlert className="size-3.5" strokeWidth={1.5} />
                </TooltipTrigger>
                <TooltipContent>Open exception</TooltipContent>
              </Tooltip>
            ) : null}
          </span>
        ),
        meta: { align: "right" },
      },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      exportName="recovery-register"
      searchPlaceholder="Search recoveries, sites, technicians…"
      rowHref={(row) => `/dashboard/recoveries/${row.reference}`}
      facets={[
        { columnId: "status", label: "Status" },
        { columnId: "refrigerant", label: "Gas" },
        { columnId: "site", label: "Location" },
        { columnId: "technician", label: "Technician" },
      ]}
    />
  );
}
