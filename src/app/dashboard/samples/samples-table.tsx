"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { StatusBadge } from "@/components/status-badge";
import { formatDateShort } from "@/lib/format";

export type SampleRow = {
  reference: string;
  container: string;
  sampledAt: string;
  laboratory: string;
  method: string;
  seal: string;
  status: string;
  effectiveGwp: number | null;
  eligibleMassPercent: number | null;
  confirmed: boolean;
};

export function SamplesTable({ rows }: { rows: SampleRow[] }) {
  const columns = useMemo<ColumnDef<SampleRow, unknown>[]>(
    () => [
      {
        accessorKey: "reference",
        header: "Sample",
        meta: { exportLabel: "Sample reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px] font-medium">{row.original.reference}</span>
        ),
      },
      {
        accessorKey: "container",
        header: "Source",
        meta: { exportLabel: "Source container" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.container}</span>
        ),
      },
      {
        accessorKey: "seal",
        header: "Seal",
        meta: { exportLabel: "Seal reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">
            {row.original.seal}
          </span>
        ),
      },
      {
        accessorKey: "sampledAt",
        header: "Sampled",
        meta: { exportLabel: "Sampled at" },
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {formatDateShort(row.original.sampledAt)}
          </span>
        ),
      },
      {
        accessorKey: "laboratory",
        header: "Laboratory",
        meta: { exportLabel: "Laboratory" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "method",
        header: "Method",
        meta: { exportLabel: "Sampling method" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "effectiveGwp",
        header: "Effective GWP",
        meta: { align: "right", exportLabel: "Effective GWP" },
        cell: ({ row }) =>
          row.original.effectiveGwp == null ? (
            <span className="text-muted-foreground/40">—</span>
          ) : (
            <span className="flex items-center justify-end gap-1.5">
              <span className="font-mono text-[12px] tabular-nums">
                {row.original.effectiveGwp.toLocaleString("en-GB")}
              </span>
              {/* An unaccepted result is a claim, not the project's answer. */}
              {!row.original.confirmed ? (
                <span className="rounded bg-muted px-1 py-px font-mono text-[9px] tracking-wide text-muted-foreground uppercase">
                  draft
                </span>
              ) : null}
            </span>
          ),
      },
      {
        accessorKey: "eligibleMassPercent",
        header: "Eligible",
        meta: { align: "right", exportLabel: "Eligible mass (%)" },
        cell: ({ row }) =>
          row.original.eligibleMassPercent == null ? (
            <span className="text-muted-foreground/40">—</span>
          ) : (
            <span className="font-mono text-[12px] tabular-nums">
              {row.original.eligibleMassPercent.toFixed(1)}%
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
      exportName="sample-register"
      searchPlaceholder="Search samples, seals, containers…"
      rowHref={(row) => `/dashboard/samples/${row.reference}`}
      facets={[
        { columnId: "status", label: "Status" },
        { columnId: "laboratory", label: "Laboratory" },
      ]}
    />
  );
}
