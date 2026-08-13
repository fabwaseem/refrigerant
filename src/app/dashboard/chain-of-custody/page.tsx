import type { Metadata } from "next";
import Link from "next/link";
import { Page, PageHeader, Panel, EmptyState } from "@/components/dashboard/page-shell";
import { LineageGraph } from "@/components/dashboard/lineage-graph";
import { Quantity } from "@/components/quantity";
import { StatusBadge } from "@/components/status-badge";
import {
  DESTRUCTIONS,
  MOVEMENTS,
  RECOVERIES,
  containerById,
  contributingRecoveries,
  destructionFeedContainer,
  lineageFor,
  technicianName,
} from "@/lib/data";
import { formatDate, formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Chain of Custody" };

export default function ChainOfCustodyPage() {
  // Anchor on the completed destruction batch — the question a verifier opens
  // this page to answer is "where did this destroyed material come from?"
  const destruction = DESTRUCTIONS.find((d) => d.destroyedQuantity > 0);
  const feedContainerId = destruction
    ? destructionFeedContainer(destruction.reference)
    : null;
  const feedContainer = feedContainerId ? containerById.get(feedContainerId) : null;
  const lineage = feedContainerId
    ? lineageFor(feedContainerId)
    : { nodes: [], edges: [] };
  const recoveries = destruction ? contributingRecoveries(destruction.reference) : [];

  // Tree rendering: destruction → feed container → source containers → recoveries
  const feedingMovements = MOVEMENTS.filter((m) =>
    m.destinations.some((d) => d.containerId === feedContainerId),
  );

  const sourceContainerIds = [
    ...new Set(feedingMovements.flatMap((m) => m.sources.map((s) => s.containerId))),
  ];

  return (
    <Page>
      <PageHeader
        title="Chain of custody"
        meta="Backward trace from a destruction batch to every contributing recovery event"
      />

      {!destruction || !feedContainer ? (
        <EmptyState
          title="No completed destruction batch"
          detail="Once material has been destroyed, its full custody chain will be traceable here."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Panel
            title="Trace"
            bodyClassName="p-4"
            action={
              <span className="text-[12px] text-muted-foreground">
                {destruction.reference} · {recoveries.length} contributing recoveries
              </span>
            }
          >
            <LineageGraph
              nodes={lineage.nodes}
              edges={lineage.edges}
              focusId={feedContainer.id}
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Lineage report tree — spec §15.4 */}
            <Panel title="Lineage report" className="lg:col-span-5" bodyClassName="p-5">
              <ul className="font-mono text-[12px] leading-relaxed">
                <li>
                  <Link
                    href={`/dashboard/destruction/${destruction.reference}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    Destruction {destruction.reference}
                  </Link>
                  <span className="ml-2 text-muted-foreground tabular-nums">
                    {formatKg(destruction.destroyedQuantity)} kg
                  </span>

                  <ul className="mt-1 ml-3 border-l pl-4">
                    <li className="mt-1">
                      <Link
                        href={`/dashboard/containers/${feedContainer.code}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {feedContainer.code}
                      </Link>
                      <span className="ml-2 text-muted-foreground tabular-nums">
                        {formatKg(destruction.feedQuantity)} kg
                      </span>

                      <ul className="mt-1 ml-3 border-l pl-4">
                        {sourceContainerIds.map((id) => {
                          const source = containerById.get(id);
                          const contributed = feedingMovements
                            .flatMap((m) => m.sources)
                            .filter((s) => s.containerId === id)
                            .reduce((a, s) => a + s.quantity, 0);
                          const sourceRecoveries = RECOVERIES.filter(
                            (r) =>
                              r.containerId === id &&
                              r.status !== "Draft" &&
                              r.status !== "Voided",
                          );

                          return (
                            <li key={id} className="mt-1.5">
                              <Link
                                href={`/dashboard/containers/${source?.code}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {source?.code}
                              </Link>
                              <span className="ml-2 text-muted-foreground tabular-nums">
                                {formatKg(contributed)} kg
                              </span>

                              <ul className="mt-0.5 ml-3 border-l pl-4">
                                {sourceRecoveries.map((recovery) => (
                                  <li key={recovery.id} className="text-muted-foreground">
                                    <Link
                                      href={`/dashboard/recoveries/${recovery.reference}`}
                                      className="underline-offset-4 hover:underline"
                                    >
                                      {recovery.reference}
                                    </Link>
                                    <span className="ml-2 tabular-nums">
                                      {formatKg(recovery.quantity)} kg
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  </ul>
                </li>
              </ul>
            </Panel>

            <Panel
              title="Contributing recoveries"
              className="lg:col-span-7"
              bodyClassName="p-0"
              action={
                <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                  {formatKg(recoveries.reduce((a, r) => a + r.quantity, 0))} kg
                </span>
              }
            >
              <div className="max-h-[30rem] overflow-y-auto">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b">
                      {["Recovery", "Date", "Technician", "Gas", "Status", "Quantity"].map(
                        (h, i) => (
                          <th
                            key={h}
                            className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                              i === 5 ? "text-right" : "text-left"
                            }`}
                          >
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {recoveries.map((recovery) => (
                      <tr key={recovery.id} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/dashboard/recoveries/${recovery.reference}`}
                            className="font-mono text-[12px] underline-offset-4 hover:underline"
                          >
                            {recovery.reference}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                          {formatDate(recovery.recoveredAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          {technicianName(recovery.technicianId)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {recovery.refrigerant}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={recovery.status} />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Quantity
                            value={recovery.quantity}
                            className="font-mono text-[12px]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </Page>
  );
}
