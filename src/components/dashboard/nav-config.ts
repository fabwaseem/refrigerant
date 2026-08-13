import {
  LayoutDashboard,
  ClipboardList,
  Container as ContainerIcon,
  ArrowLeftRight,
  FlaskConical,
  Truck,
  Flame,
  TriangleAlert,
  Paperclip,
  CalendarRange,
  Scale,
  GitBranch,
  FileText,
  FolderKanban,
  MapPin,
  Building2,
  Users,
  Settings,
  History,
  type LucideIcon,
} from "lucide-react";

import type { Permission } from "@/lib/auth/permissions";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Key into the live counts map, for the trailing badge. */
  badge?: "exceptions" | "review" | "samples";
  /**
   * Hides the item from roles that cannot use it. This is presentation only —
   * the routes and actions enforce access regardless of what the nav shows
   * (plan §18).
   */
  permission?: Permission;
};

export type NavGroup = { label: string | null; items: NavItem[] };

/** Navigation exactly as specified in UI/UX Spec §3. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Operations",
    items: [
      { href: "/dashboard/recoveries", label: "Recoveries", icon: ClipboardList, badge: "review" },
      { href: "/dashboard/containers", label: "Containers", icon: ContainerIcon },
      { href: "/dashboard/movements", label: "Movements", icon: ArrowLeftRight },
      { href: "/dashboard/samples", label: "Samples & Labs", icon: FlaskConical, badge: "samples" },
      { href: "/dashboard/shipments", label: "Shipments", icon: Truck },
      { href: "/dashboard/destruction", label: "Destruction", icon: Flame },
    ],
  },
  {
    label: "Control",
    items: [
      { href: "/dashboard/exceptions", label: "Exceptions", icon: TriangleAlert, badge: "exceptions" },
      { href: "/dashboard/evidence", label: "Evidence", icon: Paperclip },
      { href: "/dashboard/reporting-periods", label: "Reporting Periods", icon: CalendarRange },
    ],
  },
  {
    label: "Reporting",
    items: [
      { href: "/dashboard/mass-balance", label: "Mass Balance", icon: Scale },
      { href: "/dashboard/chain-of-custody", label: "Chain of Custody", icon: GitBranch },
      { href: "/dashboard/reports", label: "Reports", icon: FileText },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/dashboard/projects", label: "Projects", icon: FolderKanban },
      { href: "/dashboard/locations", label: "Locations", icon: MapPin },
      { href: "/dashboard/organisations", label: "Organisations", icon: Building2 },
      { href: "/dashboard/users", label: "Users", icon: Users, permission: "user.manage" },
      { href: "/dashboard/configuration", label: "Configuration", icon: Settings, permission: "project.configure" },
      { href: "/dashboard/audit", label: "Audit Log", icon: History, permission: "audit.read" },
    ],
  },
];
