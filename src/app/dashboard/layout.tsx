import Link from "next/link";
import { redirect } from "next/navigation";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { TopBar } from "@/components/dashboard/top-bar";
import { EmptyState } from "@/components/dashboard/page-shell";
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

  /* A real state, not an error: an account exists before an administrator grants it
     a project role. Saying so beats an empty dashboard that looks broken. */
  if (!context.activeProject) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-6">
        <div className="w-full max-w-md">
          <EmptyState
            title="No project access yet"
            detail={`${context.user.email} is signed in, but an administrator has not granted access to a project. Once they do, your work will appear here.`}
            action={
              <Link
                href="/"
                className="text-[13px] font-medium underline-offset-4 hover:underline"
              >
                Back to the site
              </Link>
            }
          />
        </div>
      </div>
    );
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
