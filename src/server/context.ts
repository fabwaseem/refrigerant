import "server-only";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { project, projectMember, reportingPeriod } from "@/db/schema";
import { getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { permissionsForRole, type Permission, type ProjectRole } from "@/lib/auth/permissions";

/**
 * Per-request dashboard context.
 *
 * Every dashboard screen needs the same four things: who is asking, which projects they
 * may see, which one is active, and what they may do in it. Resolving that once per
 * request keeps the permission decision in one place rather than scattered across
 * pages, and `cache` means the layout and the page it renders share a single query.
 */

export type DashboardProject = {
  id: string;
  projectCode: string;
  projectName: string;
  status: string;
  role: ProjectRole;
};

export type DashboardContext = {
  user: SessionUser;
  projects: DashboardProject[];
  activeProject: DashboardProject | null;
  role: ProjectRole | null;
  permissions: readonly Permission[];
  currentPeriod: {
    id: string;
    periodStart: string;
    periodEnd: string;
    status: string;
  } | null;
};

export const getDashboardContext = cache(async (): Promise<DashboardContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const memberships = await db
    .select({
      id: project.id,
      projectCode: project.projectCode,
      projectName: project.projectName,
      status: project.status,
      role: projectMember.role,
    })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(eq(projectMember.userId, user.id), eq(projectMember.status, "active")),
    );

  const projects = memberships as DashboardProject[];

  /* No membership is a legitimate state — a freshly requested account has none
     until an administrator grants one. The dashboard says so rather than 404ing. */
  const activeProject = projects[0] ?? null;

  let currentPeriod: DashboardContext["currentPeriod"] = null;
  if (activeProject) {
    const [period] = await db
      .select({
        id: reportingPeriod.id,
        periodStart: reportingPeriod.periodStart,
        periodEnd: reportingPeriod.periodEnd,
        status: reportingPeriod.status,
      })
      .from(reportingPeriod)
      .where(
        and(
          eq(reportingPeriod.projectId, activeProject.id),
          eq(reportingPeriod.status, "under_review"),
        ),
      )
      .limit(1);

    currentPeriod = period ?? null;
  }

  return {
    user,
    projects,
    activeProject,
    role: activeProject?.role ?? null,
    permissions: activeProject ? permissionsForRole(activeProject.role) : [],
    currentPeriod,
  };
});

/** Throws rather than returning null, for pages that cannot render without a project. */
export async function requireDashboardContext(): Promise<
  DashboardContext & { activeProject: DashboardProject; role: ProjectRole }
> {
  const context = await getDashboardContext();
  if (!context) throw new Error("Not authenticated");
  if (!context.activeProject || !context.role) {
    throw new Error("No project access");
  }
  return context as DashboardContext & {
    activeProject: DashboardProject;
    role: ProjectRole;
  };
}
