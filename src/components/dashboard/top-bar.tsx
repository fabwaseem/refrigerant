"use client";

import Link from "next/link";
import { Bell, ChevronDown, CircleHelp, Check } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GlobalSearch, type SearchEntry } from "./global-search";
import { StatusBadge } from "@/components/status-badge";
import type { DashboardContext } from "@/server/context";
import { formatPeriodRange, humanise } from "@/lib/labels";

export function TopBar({
  searchEntries,
  notifications,
  context,
}: {
  searchEntries: SearchEntry[];
  notifications: { id: string; title: string; detail: string; href: string }[];
  context: DashboardContext;
}) {
  const active = context.activeProject;
  const period = context.currentPeriod;
  // h-16 matches the sidebar header exactly (p-2 + a h-12 brand button), so the
  // two bottom hairlines meet as one continuous rule across the full width.
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b border-[var(--hairline)] bg-background/80 px-3 backdrop-blur-xl sm:px-4">
      <SidebarTrigger className="-ml-0.5 shrink-0" />

      {/*
        Full-bleed column rule. The header is `items-center`, which stops a
        `h-full` child from filling it — `self-stretch` is what actually spans
        the full 64px, floor to ceiling.
      */}
      <Separator
        orientation="vertical"
        className="mx-2 hidden w-px shrink-0 self-stretch bg-[var(--hairline)] sm:block"
      />

      {/* Project selector — always visible, because every operational record
          belongs to a project (UI/UX Spec §3.1). */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-2 rounded-lg px-2 text-left transition-colors duration-300 hover:bg-accent"
            />
          }
        >
          <span className="grid leading-tight">
            <span className="max-w-[9rem] truncate text-[13px] font-medium tracking-tight sm:max-w-none">
              {active?.projectName ?? "No project"}
            </span>
            <span className="hidden text-[11px] text-muted-foreground sm:block">
              {period
                ? `${formatPeriodRange(period.periodStart, period.periodEnd)} · ${humanise(period.status)}`
                : "No open reporting period"}
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="min-w-72">
          <DropdownMenuLabel className="font-normal text-muted-foreground">
            Projects
          </DropdownMenuLabel>
          {context.projects.length === 0 ? (
            <p className="px-2 py-6 text-center text-[12px] text-muted-foreground">
              No projects assigned to this account.
            </p>
          ) : (
            context.projects.map((p) => (
              <DropdownMenuItem key={p.id} className="gap-3">
                {p.id === active?.id ? (
                  <Check className="size-4 text-success" strokeWidth={1.5} />
                ) : (
                  <span className="size-4" />
                )}
                <span className="grid flex-1 leading-tight">
                  <span className="text-[13px]">{p.projectName}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {p.projectCode} · {humanise(p.role)}
                  </span>
                </span>
                <StatusBadge status={humanise(p.status)} dot={false} />
              </DropdownMenuItem>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/dashboard/projects" />}>
            Manage projects
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="ml-auto flex flex-1 items-center justify-end gap-1.5 md:ml-4 md:justify-between">
        <div className="hidden flex-1 md:block">
          <GlobalSearch entries={searchEntries} />
        </div>

        <div className="flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative flex size-9 items-center justify-center rounded-lg transition-colors duration-300 hover:bg-accent"
                />
              }
            >
              <Bell className="size-4" strokeWidth={1.5} />
              {notifications.length > 0 ? (
                <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-critical ring-2 ring-background" />
              ) : null}
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="min-w-80">
              <DropdownMenuLabel className="font-normal text-muted-foreground">
                Requires attention
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {notifications.length === 0 ? (
                <p className="px-2 py-6 text-center text-[12px] text-muted-foreground">
                  Nothing outstanding.
                </p>
              ) : (
                notifications.map((n) => (
                  <DropdownMenuItem
                    key={n.id}
                    render={<Link href={n.href} />}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <span className="text-[13px] font-medium">{n.title}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {n.detail}
                    </span>
                  </DropdownMenuItem>
                ))
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/dashboard/exceptions" />}>
                View all exceptions
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/dashboard/reporting-periods"
                  aria-label="Verification readiness"
                  className="flex size-9 items-center justify-center rounded-lg transition-colors duration-300 hover:bg-accent"
                />
              }
            >
              <CircleHelp className="size-4" strokeWidth={1.5} />
            </TooltipTrigger>
            <TooltipContent>Verification readiness</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  );
}
