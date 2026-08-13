"use client";

import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, arrIncludes } from "@/components/dashboard/data-table";
import { formatDateTime } from "@/lib/format";

export type AuditRow = {
  occurredAt: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: string;
  newValue: string;
  reason: string;
  ipAddress: string;
};

export function AuditTable({ rows }: { rows: AuditRow[] }) {
  const columns = useMemo<ColumnDef<AuditRow, unknown>[]>(
    () => [
      {
        accessorKey: "occurredAt",
        header: "Timestamp",
        meta: { exportLabel: "Timestamp" },
        cell: ({ row }) => (
          <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
            {formatDateTime(row.original.occurredAt)}
          </span>
        ),
      },
      {
        accessorKey: "actor",
        header: "Actor",
        meta: { exportLabel: "Actor" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "action",
        header: "Action",
        meta: { exportLabel: "Action" },
        filterFn: arrIncludes,
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.action}</span>
        ),
      },
      {
        accessorKey: "entityType",
        header: "Entity",
        meta: { exportLabel: "Entity type" },
        filterFn: arrIncludes,
      },
      {
        accessorKey: "entityId",
        header: "Reference",
        meta: { exportLabel: "Entity reference" },
        cell: ({ row }) => (
          <span className="font-mono text-[12px]">{row.original.entityId}</span>
        ),
      },
      {
        id: "change",
        header: "Change",
        enableSorting: false,
        cell: ({ row }) => {
          const { previousValue, newValue } = row.original;
          if (!previousValue && !newValue) {
            return <span className="text-muted-foreground/40">—</span>;
          }
          return (
            <span className="flex items-center gap-2 text-[12px]">
              {previousValue ? (
                <>
                  <span className="text-muted-foreground line-through">
                    {previousValue}
                  </span>
                  <ArrowRight
                    className="size-3 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                </>
              ) : null}
              <span className="max-w-64 truncate">{newValue}</span>
            </span>
          );
        },
      },
      {
        accessorKey: "reason",
        header: "Reason",
        meta: { exportLabel: "Reason" },
        enableSorting: false,
        cell: ({ row }) =>
          row.original.reason ? (
            <span className="block max-w-72 truncate text-[12px] text-muted-foreground">
              {row.original.reason}
            </span>
          ) : (
            <span className="text-muted-foreground/40">—</span>
          ),
      },
      {
        accessorKey: "ipAddress",
        header: "Source",
        meta: { exportLabel: "IP address" },
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-muted-foreground">
            {row.original.ipAddress}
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
      exportName="audit-history"
      searchPlaceholder="Search by actor, action, entity…"
      facets={[
        { columnId: "actor", label: "Actor" },
        { columnId: "action", label: "Action" },
        { columnId: "entityType", label: "Entity" },
      ]}
      pageSize={20}
    />
  );
}
