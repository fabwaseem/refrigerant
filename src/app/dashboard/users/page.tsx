import type { Metadata } from "next";
import { Page, PageHeader, Panel, EmptyState } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { AddMember, MemberStatus, RoleSelect, ROLES } from "./member-controls";
import { requireDashboardContext } from "@/server/context";
import { listMembers, listUnassignedUsers } from "@/server/queries/admin";
import { permissionsForRole, roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Users" };

/** Live data — who may do what on this project. */
export default async function UsersPage() {
  const { activeProject, role, user } = await requireDashboardContext();
  const canManage = roleHasPermission(role, "user.manage");

  const [members, candidates] = await Promise.all([
    listMembers(activeProject.id),
    canManage ? listUnassignedUsers(activeProject.id) : Promise.resolve([]),
  ]);

  const activeAdmins = members.filter(
    (m) => m.role === "admin" && m.status === "active",
  ).length;

  return (
    <Page>
      <PageHeader
        title="Users"
        meta={
          <>
            {members.length} {members.length === 1 ? "member" : "members"} on{" "}
            {activeProject.projectCode}
          </>
        }
        actions={
          canManage ? (
            <AddMember
              projectId={activeProject.id}
              candidates={candidates.map((c) => ({
                id: c.id,
                name: c.name,
                email: c.email,
                organisation: c.organisation,
              }))}
            />
          ) : undefined
        }
      />

      <Panel title="Members" bodyClassName="p-0" className="mb-4">
        {members.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No members" detail="Nobody has a role on this project." />
          </div>
        ) : (
          <ul className="divide-y">
            {members.map((member) => {
              const isLastAdmin =
                member.role === "admin" && member.status === "active" && activeAdmins === 1;

              return (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[13px] font-medium">{member.name}</span>
                      {member.userId === user.id ? (
                        <span className="rounded bg-muted px-1 py-px font-mono text-[9px] tracking-wide text-muted-foreground uppercase">
                          you
                        </span>
                      ) : null}
                      <StatusBadge status={humanise(member.status)} dot={false} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {member.email}
                      {member.organisation ? ` · ${member.organisation}` : ""} · since{" "}
                      {formatDate(member.since.toISOString())}
                    </p>
                    {isLastAdmin ? (
                      <p className="mt-1 text-[11px] text-warning">
                        The only active administrator — their role and access are locked
                        until another one exists.
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {canManage ? (
                      <>
                        <RoleSelect
                          projectId={activeProject.id}
                          userId={member.userId}
                          role={member.role}
                          disabled={isLastAdmin}
                        />
                        {!isLastAdmin ? (
                          <MemberStatus
                            projectId={activeProject.id}
                            userId={member.userId}
                            status={member.status}
                          />
                        ) : null}
                      </>
                    ) : (
                      <span className="text-[12px] text-muted-foreground">
                        {humanise(member.role)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* What each role can actually do — the matrix, not a description of it. */}
      <Panel title="Roles" bodyClassName="p-0">
        <ul className="divide-y">
          {ROLES.map((r) => {
            const permissions = permissionsForRole(r.value);
            return (
              <li key={r.value} className="px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-medium">{r.label}</span>
                  <span className="text-[12px] text-muted-foreground">{r.detail}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {permissions.length} permissions
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted-foreground">
                  {permissions.join(" · ")}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          There is no inheritance between roles. Each holds exactly the permissions
          listed — &ldquo;project manager inherits technician&rdquo; is how a verifier
          eventually acquires write access by accident.
        </p>
      </Panel>
    </Page>
  );
}
