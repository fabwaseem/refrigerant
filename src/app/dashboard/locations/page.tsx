import type { Metadata } from "next";
import { MapPin } from "lucide-react";
import { Page, PageHeader, Panel } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { COLLECTION_POINTS, EQUIPMENT, RECOVERIES } from "@/lib/data";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Locations" };

export default function LocationsPage() {
  return (
    <Page>
      <PageHeader
        title="Locations"
        meta={`${COLLECTION_POINTS.length} collection points · ${EQUIPMENT.length} registered equipment assets`}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {COLLECTION_POINTS.map((site) => {
          const equipment = EQUIPMENT.filter((e) => e.collectionPointId === site.id);
          const recoveries = RECOVERIES.filter(
            (r) => r.collectionPointId === site.id && r.status !== "Draft",
          );
          const recovered = recoveries.reduce((a, r) => a + r.quantity, 0);

          return (
            <Panel key={site.id} bodyClassName="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-medium">{site.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {site.reference}
                  </p>
                </div>
                <StatusBadge status={site.status} />
              </div>

              <p className="mt-3 text-[12px] text-muted-foreground">{site.address}</p>
              <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                <MapPin className="size-3" strokeWidth={1.5} />
                {site.lat.toFixed(4)}, {site.lng.toFixed(4)}
              </p>

              <dl className="mt-4 grid grid-cols-3 gap-3 border-t pt-4">
                <div>
                  <dt className="text-[10px] tracking-[0.06em] text-muted-foreground uppercase">
                    Equipment
                  </dt>
                  <dd className="mt-0.5 font-mono text-[15px] tabular-nums">
                    {equipment.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] tracking-[0.06em] text-muted-foreground uppercase">
                    Recoveries
                  </dt>
                  <dd className="mt-0.5 font-mono text-[15px] tabular-nums">
                    {recoveries.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] tracking-[0.06em] text-muted-foreground uppercase">
                    Recovered
                  </dt>
                  <dd className="mt-0.5 font-mono text-[15px] tabular-nums">
                    {formatKg(recovered)}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-[11px] text-muted-foreground">{site.siteType}</p>
            </Panel>
          );
        })}
      </div>
    </Page>
  );
}
