"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  ListFilter,
  Search,
  X,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type FacetConfig = { columnId: string; label: string };

/**
 * The operational register table (UI/UX Spec §5): sort, filter, search, export.
 * One implementation shared by every register so the interaction model is
 * identical whether you are looking at recoveries, containers or shipments.
 */
export function DataTable<T extends object>({
  columns,
  data,
  facets = [],
  searchPlaceholder = "Search…",
  rowHref,
  exportName = "export",
  emptyMessage = "No records match these filters.",
  pageSize = 15,
}: {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  facets?: FacetConfig[];
  searchPlaceholder?: string;
  rowHref?: (row: T) => string;
  exportName?: string;
  emptyMessage?: string;
  pageSize?: number;
}) {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnFilters, globalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    initialState: { pagination: { pageSize } },
    globalFilterFn: "includesString",
  });

  const activeFilters = columnFilters.length + (globalFilter ? 1 : 0);

  const exportCsv = useMemo(
    () => () => {
      const visible = table.getVisibleLeafColumns();
      const header = visible.map((c) =>
        String(
          (c.columnDef.meta as { exportLabel?: string } | undefined)?.exportLabel ??
            c.id,
        ),
      );
      const rows = table.getFilteredRowModel().rows.map((row) =>
        visible.map((c) => {
          const value = row.getValue(c.id);
          if (value == null) return "";
          return typeof value === "string" || typeof value === "number"
            ? String(value)
            : JSON.stringify(value);
        }),
      );

      const csv = [header, ...rows]
        .map((cells) =>
          cells
            .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\r\n");

      const blob = new Blob([`﻿${csv}`], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${exportName}-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
    [table, exportName],
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* ---------------- Controls ---------------- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.5}
          />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-9 pl-9 text-[13px]"
          />
        </div>

        {facets.map((facet) => (
          <FacetFilter key={facet.columnId} table={table} facet={facet} />
        ))}

        {activeFilters > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 gap-1.5 text-[13px]"
            onClick={() => {
              setColumnFilters([]);
              setGlobalFilter("");
            }}
          >
            <X className="size-3.5" strokeWidth={1.5} />
            Reset
          </Button>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[12px] tabular-nums text-muted-foreground sm:inline">
            {table.getFilteredRowModel().rows.length} of {data.length}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 text-[13px]"
            onClick={exportCsv}
          >
            <Download className="size-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Export</span>
          </Button>
        </div>
      </div>

      {/* ---------------- Table ---------------- */}
      <div className="min-w-0 overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const sortable = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const align = (
                    header.column.columnDef.meta as
                      | { align?: "right" | "center" }
                      | undefined
                  )?.align;

                  return (
                    <TableHead
                      key={header.id}
                      className={cn(
                        "h-9 px-3 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase",
                        align === "right" && "text-right",
                        align === "center" && "text-center",
                      )}
                    >
                      {header.isPlaceholder ? null : sortable ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "inline-flex items-center gap-1 transition-colors hover:text-foreground",
                            align === "right" && "flex-row-reverse",
                          )}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sorted === "asc" ? (
                            <ArrowUp className="size-3" strokeWidth={1.75} />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="size-3" strokeWidth={1.75} />
                          ) : (
                            <span className="size-3" />
                          )}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns.length}
                  className="h-28 text-center text-[13px] text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => {
                const href = rowHref?.(row.original);
                return (
                  <TableRow
                    key={row.id}
                    onClick={href ? () => router.push(href) : undefined}
                    tabIndex={href ? 0 : undefined}
                    onKeyDown={
                      href
                        ? (e) => {
                            if (e.key === "Enter") router.push(href);
                          }
                        : undefined
                    }
                    className={cn(
                      "border-b last:border-b-0",
                      href &&
                        "cursor-pointer transition-colors duration-200 focus-visible:bg-accent focus-visible:outline-none",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const align = (
                        cell.column.columnDef.meta as
                          | { align?: "right" | "center" }
                          | undefined
                      )?.align;
                      return (
                        <TableCell
                          key={cell.id}
                          className={cn(
                            "px-3 py-2.5 text-[13px] whitespace-nowrap",
                            align === "right" && "text-right",
                            align === "center" && "text-center",
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* ---------------- Pagination ---------------- */}
      {table.getPageCount() > 1 ? (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            Page {table.getState().pagination.pageIndex + 1} of{" "}
            {table.getPageCount()}
          </span>
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[13px]"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft className="size-3.5" strokeWidth={1.5} />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[13px]"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              Next
              <ChevronRight className="size-3.5" strokeWidth={1.5} />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function FacetFilter<T>({
  table,
  facet,
}: {
  table: ReturnType<typeof useReactTable<T>>;
  facet: FacetConfig;
}) {
  const column = table.getColumn(facet.columnId);
  if (!column) return null;

  const selected = new Set((column.getFilterValue() as string[]) ?? []);
  const options = [...column.getFacetedUniqueValues().keys()]
    .filter((v): v is string => typeof v === "string")
    .sort();

  if (options.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-[13px]" />
        }
      >
        <ListFilter className="size-3.5" strokeWidth={1.5} />
        {facet.label}
        {selected.size > 0 ? (
          <span className="ml-0.5 rounded bg-primary px-1.5 py-px font-mono text-[10px] tabular-nums text-primary-foreground">
            {selected.size}
          </span>
        ) : null}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel className="font-normal text-muted-foreground">
          {facet.label}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option}
            checked={selected.has(option)}
            onCheckedChange={(checked) => {
              const next = new Set(selected);
              if (checked) next.add(option);
              else next.delete(option);
              column.setFilterValue(next.size ? [...next] : undefined);
            }}
          >
            <span className="text-[13px]">{option}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Column filter fn for the faceted multi-select dropdowns above. */
export function arrIncludes(
  row: { getValue: (id: string) => unknown },
  columnId: string,
  filterValue: string[],
): boolean {
  if (!filterValue?.length) return true;
  return filterValue.includes(String(row.getValue(columnId)));
}
