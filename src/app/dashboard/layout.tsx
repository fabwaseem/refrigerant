import { redirect } from "next/navigation";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { TopBar } from "@/components/dashboard/top-bar";
import type { SearchEntry } from "@/components/dashboard/global-search";
import { getDashboardContext } from "@/server/context";
import { countRecoveriesNeedingReview } from "@/server/queries/recoveries";
import { buildSearchIndex } from "@/server/queries/search";
import { getOpenExceptions } from "@/server/queries/exceptions";

export default async function DashboardLayout({
  children,
}: LayoutProps<"/dashboard">) {
  const context = await getDashboardContext();

  // Middleware already redirected anonymous visitors; this covers a session that
  // expired between the edge check and here.
  if (!context) redirect("/sign-in?next=/dashboard");

  /*
   * A real state, not an error: an account exists before it holds a project role.
   *
   * It is also a dead end if left as one — every route under /dashboard is gated
   * here, including the screens that create a project, so a deployment with no
   * projects could never onboard itself through the interface. `/setup` sits outside
   * this layout for exactly that reason.
   */
  if (!context.activeProject) {
    redirect("/setup");
  }

  const projectId = context.activeProject.id;

  const [reviewCount, exceptions, searchEntries] = await Promise.all([
    countRecoveriesNeedingReview(projectId),
    getOpenExceptions(projectId),
    buildSearchIndex(projectId),
  ]);

  const counts = {
    exceptions: exceptions.length,
    review: reviewCount,
    samples: 0,
  };

  const notifications = exceptions
    .filter((e) => e.severity === "material" || e.severity === "blocking")
    .map((e) => ({
      id: e.id,
      title: e.affectedEntityLabel ?? e.exceptionType,
      detail: e.exceptionType,
      href: `/dashboard/exceptions/${e.exceptionReference}`,
    }));

  return (
    <SidebarProvider>
      <AppSidebar counts={counts} context={context} />
      {/*
        No `overflow-x-hidden` here: an overflow container establishes a new scroll
        context, which silently stops the sticky top bar from pinning to the
        viewport. Horizontal overflow is handled inside each table's own scroller.
      */}
      <SidebarInset className="min-w-0">
        <TopBar
          searchEntries={searchEntries as SearchEntry[]}
          notifications={notifications}
          context={context}
        />
        <div className="min-w-0 flex-1">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
