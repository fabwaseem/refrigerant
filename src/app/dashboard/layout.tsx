import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { TopBar } from "@/components/dashboard/top-bar";
import type { SearchEntry } from "@/components/dashboard/global-search";
import {
  CONTAINERS,
  DESTRUCTIONS,
  OPEN_EXCEPTIONS,
  RECOVERIES,
  SAMPLES,
  SHIPMENTS,
  containerBalance,
  siteName,
  technicianName,
} from "@/lib/data";
import { formatKg } from "@/lib/format";

/** Flattened search index across every operational entity (spec §25). */
function buildSearchIndex(): SearchEntry[] {
  return [
    ...CONTAINERS.map((c) => ({
      id: c.id,
      label: c.code,
      kind: "Containers",
      detail: `${c.containerType} · ${formatKg(containerBalance(c.id))} kg`,
      href: `/dashboard/containers/${c.code}`,
    })),
    ...RECOVERIES.slice(0, 40).map((r) => ({
      id: r.id,
      label: r.reference,
      kind: "Recoveries",
      detail: `${r.refrigerant} · ${technicianName(r.technicianId)} · ${siteName(r.collectionPointId)}`,
      href: `/dashboard/recoveries/${r.reference}`,
    })),
    ...SAMPLES.map((s) => ({
      id: s.id,
      label: s.reference,
      kind: "Samples",
      detail: `${s.status} · ${s.method}`,
      href: `/dashboard/samples/${s.reference}`,
    })),
    ...SHIPMENTS.map((s) => ({
      id: s.id,
      label: s.reference,
      kind: "Shipments",
      detail: `${s.status} · ${s.transporter}`,
      href: `/dashboard/shipments/${s.reference}`,
    })),
    ...DESTRUCTIONS.map((d) => ({
      id: d.id,
      label: d.reference,
      kind: "Destruction",
      detail: `${d.batchReference} · ${d.status}`,
      href: `/dashboard/destruction/${d.reference}`,
    })),
  ];
}

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const counts = {
    exceptions: OPEN_EXCEPTIONS.length,
    review: RECOVERIES.filter((r) => r.status === "Under Review").length,
    samples: SAMPLES.filter((s) => s.status !== "Analysed").length,
  };

  const notifications = OPEN_EXCEPTIONS.filter((e) => e.severity === "High").map(
    (e) => ({
      id: e.id,
      title: e.entityLabel,
      detail: e.exceptionType,
      href: `/dashboard/exceptions/${e.reference}`,
    }),
  );

  return (
    <SidebarProvider>
      <AppSidebar counts={counts} />
      {/*
        No `overflow-x-hidden` here: an overflow container establishes a new
        scroll context, which silently stops the sticky top bar from pinning to
        the viewport. Horizontal overflow is handled where it actually occurs —
        inside each table's own scroller.
      */}
      <SidebarInset className="min-w-0">
        <TopBar searchEntries={buildSearchIndex()} notifications={notifications} />
        <div className="min-w-0 flex-1">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
