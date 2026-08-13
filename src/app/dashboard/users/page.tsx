import type { Metadata } from "next";
import { Check, X } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { ORGANISATIONS, RECOVERIES, TECHNICIANS } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Users" };

/** Explicit action permissions, not page visibility (MVP plan §33). */
const PERMISSIONS = [
  "recovery.create",
  "recovery.review",
  "movement.create",
  "analysis.submit",
  "destruction.approve",
  "period.lock",
  "audit.read",
] as const;

const ROLE_MATRIX: Record<string, readonly boolean[]> = {
  Administrator: [true, true, true, true, true, true, true],
  "Project manager": [true, true, true, true, true, true, true],
  "Field technician": [true, false, false, false, false, false, false],
  "Facility operator": [false, false, true, false, false, false, false],
  "Laboratory / QA": [false, false, false, true, false, false, false],
  "Auditor / verifier": [false, false, false, false, false, false, true],
};

export default function UsersPage() {
  return (
    <Page>
      <PageHeader
        title="Users & roles"
        meta="Permissions are enforced server-side by action, never by hiding buttons"
      />

      <div className="flex flex-col gap-4">
        <Panel title="Technicians" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b">
                  {[
                    "Name",
                    "Reference",
                    "Organisation",
                    "Licence",
                    "Expiry",
                    "Recoveries",
                    "Status",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="px-4 py-2.5 text-left text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TECHNICIANS.map((technician) => {
                  const org = ORGANISATIONS.find(
                    (o) => o.id === technician.organisationId,
                  );
                  const count = RECOVERIES.filter(
                    (r) => r.technicianId === technician.id,
                  ).length;
                  const expiringSoon =
                    new Date(technician.licenceExpiry).getTime() -
                      new Date("2026-08-13").getTime() <
                    60 * 86_400_000;

                  return (
                    <tr key={technician.id} className="border-b last:border-b-0">
                      <td className="px-4 py-3 font-medium">{technician.name}</td>
                      <td className="px-4 py-3 font-mono text-[12px]">
                        {technician.reference}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{org?.name}</td>
                      <td className="px-4 py-3 font-mono text-[12px] text-muted-foreground">
                        {technician.licence}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 whitespace-nowrap",
                          expiringSoon ? "text-warning" : "text-muted-foreground",
                        )}
                      >
                        {formatDate(technician.licenceExpiry)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] tabular-nums">
                        {count}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={technician.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Role permission matrix" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b">
                  <th className="px-4 py-2.5 text-left text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase">
                    Role
                  </th>
                  {PERMISSIONS.map((permission) => (
                    <th
                      key={permission}
                      className="px-3 py-2.5 text-center font-mono text-[10px] font-medium whitespace-nowrap text-muted-foreground"
                    >
                      {permission}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(ROLE_MATRIX).map(([role, grants]) => (
                  <tr key={role} className="border-b last:border-b-0">
                    <td className="px-4 py-3 whitespace-nowrap">{role}</td>
                    {grants.map((granted, i) => (
                      <td key={i} className="px-3 py-3 text-center">
                        {granted ? (
                          <Check
                            className="mx-auto size-3.5 text-success"
                            strokeWidth={2}
                          />
                        ) : (
                          <X
                            className="mx-auto size-3.5 text-muted-foreground/30"
                            strokeWidth={1.75}
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
