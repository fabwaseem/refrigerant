"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CircleUser, ChevronsUpDown, LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Mark } from "@/components/landing/mark";
import { NAV_GROUPS } from "./nav-config";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/auth/client";
import type { DashboardContext } from "@/server/context";
import { roleHasPermission } from "@/lib/auth/permissions";

/** Human label for a project role. */
const ROLE_LABEL: Record<string, string> = {
  admin: "Administrator",
  project_manager: "Project manager",
  technician: "Field technician",
  facility_operator: "Facility operator",
  laboratory: "Laboratory / QA",
  destruction_facility: "Destruction facility",
  verifier: "Auditor / verifier",
};

export function AppSidebar({
  counts,
  context,
}: {
  counts: { exceptions: number; review: number; samples: number };
  context: DashboardContext;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const role = context.role;

  return (
    <Sidebar collapsible="icon">
      {/* h-16: p-2 + the h-12 brand button. Must equal the top bar so the two
          bottom hairlines read as one rule across the full width. */}
      <SidebarHeader className="h-16 justify-center border-b border-[var(--hairline)]">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="gap-3"
              render={<Link href="/dashboard" />}
            >
              <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Mark className="size-4" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-[13px] font-medium tracking-tight">
                  Cryolith
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {context.activeProject?.projectCode ?? "—"}
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {NAV_GROUPS.map((group, i) => (
          <SidebarGroup key={group.label ?? `group-${i}`}>
            {group.label ? (
              <SidebarGroupLabel className="text-[10px] font-medium tracking-[0.14em] uppercase">
                {group.label}
              </SidebarGroupLabel>
            ) : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items
                  .filter((item) => !item.permission || (role && roleHasPermission(role, item.permission)))
                  .map((item) => {
                  // Exact match at the dashboard root, prefix match elsewhere so
                  // a detail page keeps its register highlighted.
                  const active =
                    item.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : pathname.startsWith(item.href);
                  const count = item.badge ? counts[item.badge] : 0;

                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={item.label}
                        className="gap-2.5"
                        render={<Link href={item.href} />}
                      >
                        <item.icon strokeWidth={1.5} />
                        <span className="text-[13px]">{item.label}</span>
                      </SidebarMenuButton>
                      {count > 0 ? (
                        <SidebarMenuBadge
                          className={cn(
                            "tabular-nums",
                            item.badge === "exceptions" &&
                              "bg-critical-muted text-critical-foreground dark:text-critical",
                          )}
                        >
                          {count}
                        </SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-[var(--hairline)]">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<SidebarMenuButton size="lg" className="gap-3" />}
              >
                <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <CircleUser className="size-4" strokeWidth={1.5} />
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-[13px] font-medium">
                    {context.user.name}
                  </span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {role ? (ROLE_LABEL[role] ?? role) : "No project role"}
                  </span>
                </span>
                <ChevronsUpDown className="ml-auto size-4" strokeWidth={1.5} />
              </DropdownMenuTrigger>

              <DropdownMenuContent side="top" align="start" className="min-w-56">
                <DropdownMenuLabel className="font-normal text-muted-foreground">
                  {context.user.email}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() =>
                    setTheme(resolvedTheme === "dark" ? "light" : "dark")
                  }
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="size-4" strokeWidth={1.5} />
                  ) : (
                    <Moon className="size-4" strokeWidth={1.5} />
                  )}
                  {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await signOut();
                    router.push("/sign-in");
                    router.refresh();
                  }}
                >
                  <LogOut className="size-4" strokeWidth={1.5} />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
