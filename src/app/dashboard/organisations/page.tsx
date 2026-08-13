import type { Metadata } from "next";
import { Page, PageHeader, Panel, EmptyState } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { OrganisationForm, OrganisationStatus } from "./organisation-forms";
import { requireDashboardContext } from "@/server/context";
import { listOrganisations } from "@/server/queries/admin";
import { humanise } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Organisations" };

/** Live data. Every counterparty in the chain of custody is one of these. */
export default async function OrganisationsPage() {
  const { user } = await requireDashboardContext();
  const organisations = await listOrganisations();

  const canEdit = user.status === "active";

  /* Grouped by type, because the question is almost always "who are our
     laboratories?" rather than "show me everyone alphabetically". */
  const groups = new Map<string, typeof organisations>();
  for (const org of organisations) {
    const list = groups.get(org.organisationType) ?? [];
    list.push(org);
    groups.set(org.organisationType, list);
  }

  return (
    <Page>
      <PageHeader
        title="Organisations"
        meta={
          organisations.length === 0
            ? "No organisations yet"
            : `${organisations.length} across ${groups.size} ${groups.size === 1 ? "type" : "types"}`
        }
        actions={<OrganisationForm canCreate={canEdit} />}
      />

      {organisations.length === 0 ? (
        <Panel bodyClassName="p-4">
          <EmptyState
            title="No organisations"
            detail="A project needs a proponent — the body accountable for it. Laboratories, transporters and destruction facilities are added here too."
          />
        </Panel>
      ) : (
        <div className="flex flex-col gap-4">
          {[...groups.entries()].map(([type, list]) => (
            <Panel key={type} title={humanise(type)} bodyClassName="p-0">
              <ul className="divide-y">
                {list.map((org) => {
                  const usage = org.projects + org.technicians + org.sites;
                  return (
                    <li
                      key={org.id}
                      className="flex flex-wrap items-start justify-between gap-4 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-[13px] font-medium">{org.legalName}</span>
                          {org.tradingName && org.tradingName !== org.legalName ? (
                            <span className="text-[12px] text-muted-foreground">
                              trading as {org.tradingName}
                            </span>
                          ) : null}
                          <StatusBadge status={humanise(org.status)} dot={false} />
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {org.country}
                          {org.registrationNumber ? ` · ${org.registrationNumber}` : ""}
                          {org.contactName ? ` · ${org.contactName}` : ""}
                          {org.contactEmail ? ` · ${org.contactEmail}` : ""}
                        </p>
                        <p
                          className={cn(
                            "mt-1 text-[11px]",
                            usage > 0 ? "text-muted-foreground" : "text-muted-foreground/60",
                          )}
                        >
                          {usage === 0
                            ? "Not referenced yet"
                            : [
                                org.projects > 0 ? `${org.projects} projects` : null,
                                org.sites > 0 ? `${org.sites} sites` : null,
                                org.technicians > 0
                                  ? `${org.technicians} technicians`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                        </p>
                      </div>

                      {canEdit ? (
                        <OrganisationStatus
                          organisationId={org.id}
                          status={org.status}
                          usage={usage}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </Page>
  );
}
