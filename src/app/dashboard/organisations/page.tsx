import type { Metadata } from "next";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { ORGANISATIONS } from "@/lib/data";

export const metadata: Metadata = { title: "Organisations" };

export default function OrganisationsPage() {
  return (
    <Page>
      <PageHeader
        title="Organisations"
        meta={`${ORGANISATIONS.length} counterparties across the custody chain`}
      />

      <Panel bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b">
                {["Organisation", "Role", "Country", "Status"].map((heading) => (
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
              {ORGANISATIONS.map((org) => (
                <tr key={org.id} className="border-b last:border-b-0">
                  <td className="px-4 py-3 font-medium">{org.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{org.type}</td>
                  <td className="px-4 py-3 text-muted-foreground">{org.country}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={org.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  );
}
