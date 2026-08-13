import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { project, projectMember, reportingPeriod } from "@/db/schema";
import { auth } from "./auth";
import {
  roleHasPermission,
  type Permission,
  type ProjectRole,
} from "./permissions";

/**
 * Server-side authorisation.
 *
 * Plan §18: "Do not rely on hidden UI buttons for access control." Every mutation
 * calls `requirePermission` before touching the database. The UI may additionally hide
 * controls, but that is a courtesy, not the control.
 */

export class AuthenticationError extends Error {
  readonly status = 401;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
  }
}

export class AuthorizationError extends Error {
  readonly status = 403;
  constructor(message = "You do not have permission to perform this action") {
    super(message);
    this.name = "AuthorizationError";
  }
}

export class PeriodLockedError extends Error {
  readonly status = 409;
  constructor(message = "The reporting period is locked and cannot accept changes") {
    super(message);
    this.name = "PeriodLockedError";
  }
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  organisationId: string | null;
  status: string;
};

/** Deduplicated per request — several components may ask for the session. */
export const getSession = cache(async () => {
  const result = await auth.api.getSession({ headers: await headers() });
  return result ?? null;
});

export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session?.user) return null;

  const u = session.user as unknown as SessionUser;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    organisationId: u.organisationId ?? null,
    status: u.status ?? "active",
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthenticationError();

  /* A suspended account keeps its history but loses its ability to act (plan §5.3). */
  if (user.status !== "active") {
    throw new AuthorizationError("This account is suspended");
  }
  return user;
}

export type ProjectAccess = {
  user: SessionUser;
  projectId: string;
  role: ProjectRole;
};

/** The user's active role on a project, or null if they have no active membership. */
export const getProjectRole = cache(
  async (userId: string, projectId: string): Promise<ProjectRole | null> => {
    const [row] = await db
      .select({ role: projectMember.role, status: projectMember.status })
      .from(projectMember)
      .where(
        and(
          eq(projectMember.userId, userId),
          eq(projectMember.projectId, projectId),
        ),
      )
      .limit(1);

    if (!row || row.status !== "active") return null;
    return row.role as ProjectRole;
  },
);

/**
 * Project isolation. A user who is not a member of a project must not be able to
 * observe that the project exists, so this throws the same error either way.
 */
export async function requireProjectAccess(projectId: string): Promise<ProjectAccess> {
  const user = await requireUser();
  const role = await getProjectRole(user.id, projectId);
  if (!role) throw new AuthorizationError("No access to this project");
  return { user, projectId, role };
}

/** The gate every mutation passes through. */
export async function requirePermission(
  projectId: string,
  permission: Permission,
): Promise<ProjectAccess> {
  const access = await requireProjectAccess(projectId);

  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "${permission}"`,
    );
  }
  return access;
}

/**
 * Writes must additionally be refused against a locked period (REQ-05). Callers that
 * touch material records pass the period they are writing into.
 */
export async function assertPeriodWritable(reportingPeriodId: string): Promise<void> {
  const [period] = await db
    .select({ status: reportingPeriod.status })
    .from(reportingPeriod)
    .where(eq(reportingPeriod.id, reportingPeriodId))
    .limit(1);

  if (!period) throw new AuthorizationError("Unknown reporting period");

  if (period.status === "locked" || period.status === "submitted" || period.status === "verified") {
    throw new PeriodLockedError(
      `Reporting period is ${period.status}; material records cannot be changed`,
    );
  }
}

/** Projects the current user can see, for the project selector. */
export async function listAccessibleProjects(userId: string) {
  return db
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
      and(
        eq(projectMember.userId, userId),
        eq(projectMember.status, "active"),
      ),
    );
}
