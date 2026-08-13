import type { Metadata } from "next";
import { Page, PageHeader, Panel, EmptyState } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import {
  EquipmentForm,
  SiteForm,
  SiteStatus,
  TechnicianForm,
  TechnicianStatus,
} from "./location-forms";
import { requireDashboardContext } from "@/server/context";
import {
  getFormOptions,
  listCollectionPoints,
  listEquipment,
  listTechnicians,
} from "@/server/queries/admin";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Locations" };

/**
 * Live data — the physical world the ledger refers to.
 *
 * Sites, the equipment at them and the people who work on it are one screen because
 * they are set up in one sitting, and each depends on the one before it.
 */
export default async function LocationsPage() {
  const { activeProject, role } = await requireDashboardContext();
  const canConfigure = roleHasPermission(role, "project.configure");

  const [sites, assets, technicians, options] = await Promise.all([
    listCollectionPoints(activeProject.id),
    listEquipment(activeProject.id),
    listTechnicians(),
    getFormOptions(activeProject.id),
  ]);

  return (
    <Page>
      <PageHeader
        title="Locations"
        meta={`${sites.length} sites · ${assets.length} equipment assets · ${technicians.length} technicians`}
        actions={
          <SiteForm
            projectId={activeProject.id}
            organisations={options.organisations.map((o) => ({ id: o.id, name: o.name }))}
            canCreate={canConfigure}
          />
        }
      />

      {/* ---------------- Sites ---------------- */}
      <Panel title="Collection points" bodyClassName="p-0" className="mb-4">
        {sites.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No collection points"
              detail="A recovery happens at a site. Add one before recording any work."
            />
          </div>
        ) : (
          <ul className="divide-y">
            {sites.map((site) => (
              <li
                key={site.id}
                className="flex flex-wrap items-start justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-medium">{site.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {site.siteReference}
                    </span>
                    <StatusBadge status={humanise(site.status)} dot={false} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {[site.siteType, site.address, site.organisation, site.contactPerson]
                      .filter(Boolean)
                      .join(" · ") || "No further detail recorded"}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {site.equipmentCount} equipment · {site.recoveryCount} recoveries
                    {site.latitude && site.longitude
                      ? ` · ${Number(site.latitude).toFixed(4)}, ${Number(site.longitude).toFixed(4)}`
                      : ""}
                  </p>
                </div>

                {canConfigure ? (
                  <SiteStatus
                    projectId={activeProject.id}
                    id={site.id}
                    status={site.status}
                    recoveryCount={site.recoveryCount}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* ---------------- Equipment ---------------- */}
      <Panel
        title="Equipment"
        bodyClassName="p-0"
        className="mb-4"
        action={
          <EquipmentForm
            projectId={activeProject.id}
            sites={sites
              .filter((s) => s.status === "active")
              .map((s) => ({ id: s.id, name: s.name }))}
            refrigerants={options.refrigerants}
            canCreate={canConfigure}
          />
        }
      >
        {assets.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No equipment"
              detail="Every recovery names the asset it came from — that is what ties refrigerant to a physical source."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b">
                  {["Reference", "Type", "Site", "Refrigerant", "Charge", "Recoveries", "Status"].map(
                    (h, i) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                          i === 4 || i === 5 ? "text-right" : "text-left"
                        }`}
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {assets.map((asset) => (
                  <tr key={asset.id} className="border-b last:border-b-0">
                    <td className="px-4 py-2.5 font-mono text-[12px] font-medium">
                      {asset.equipmentReference}
                    </td>
                    <td className="px-4 py-2.5">
                      {asset.equipmentType}
                      {asset.manufacturer ? (
                        <span className="block text-[11px] text-muted-foreground">
                          {asset.manufacturer} {asset.model ?? ""}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{asset.site ?? "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      {asset.refrigerant ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                      {asset.nameplateCharge ? Number(asset.nameplateCharge).toFixed(1) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                      {asset.recoveryCount}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={humanise(asset.status)} dot={false} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* ---------------- Technicians ---------------- */}
      <Panel
        title="Technicians"
        bodyClassName="p-0"
        action={
          <TechnicianForm
            projectId={activeProject.id}
            organisations={options.organisations.map((o) => ({ id: o.id, name: o.name }))}
            canCreate={canConfigure}
          />
        }
      >
        {technicians.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No technicians"
              detail="A recovery names the person who performed it, and their licence is checked against the date of the work."
            />
          </div>
        ) : (
          <ul className="divide-y">
            {technicians.map((tech) => (
              <li
                key={tech.id}
                className="flex flex-wrap items-start justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-medium">{tech.fullName}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {tech.technicianReference}
                    </span>
                    <StatusBadge status={humanise(tech.status)} dot={false} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {[tech.organisation, tech.email, tech.phone].filter(Boolean).join(" · ") ||
                      "No contact details"}
                  </p>
                  <p className="mt-1 text-[11px]">
                    <span
                      className={
                        tech.licenceExpiringSoon ? "text-warning" : "text-muted-foreground"
                      }
                    >
                      {tech.licenceExpiry
                        ? `Licence ${tech.licenceReference ?? ""} to ${formatDate(tech.licenceExpiry)}`
                        : "No licence expiry recorded"}
                    </span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {tech.recoveryCount} recoveries
                    </span>
                  </p>
                </div>

                {canConfigure ? (
                  <TechnicianStatus
                    projectId={activeProject.id}
                    technicianId={tech.id}
                    status={tech.status}
                    recoveryCount={tech.recoveryCount}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
