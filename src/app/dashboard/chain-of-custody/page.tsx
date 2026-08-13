import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, FileText, PenLine, TriangleAlert } from "lucide-react";
import {
  Page,
  PageHeader,
  Panel,
  EmptyState,
} from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { Quantity } from "@/components/quantity";
import { requireDashboardContext } from "@/server/context";
import { custodyChain, listCustodyChains } from "@/server/queries/custody";
import { humanise } from "@/lib/labels";
import { formatDate, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Chain of custody" };

/**
 * The verifier's screen — workflow W10.
 *
 * Enter at a destruction batch, walk backwards to every contributing recovery and the
 * evidence behind it. This is the question the whole product exists to answer, so the
 * page states plainly whether the chain accounts for the batch or falls short.
 */
export default async function ChainOfCustodyPage({
  searchParams,
}: PageProps<"/dashboard/chain-of-custody">) {
  const { activeProject } = await requireDashboardContext();
  const params = await searchParams;

  const batches = await listCustodyChains(activeProject.id);
  const selected =
    typeof params.batch === "string" ? params.batch : (batches[0]?.reference ?? null);

  const chain = selected ? await custodyChain(activeProject.id, selected) : null;

  return (
    <Page>
      <PageHeader
        title="Chain of custody"
        meta="Start at a destruction batch and trace backwards to every recovery that fed it"
      />

      {batches.length === 0 ? (
        <Panel bodyClassName="p-4">
          <EmptyState
            title="No destruction batches yet"
            detail="A chain of custody is traced backwards from a destruction event. Once material has been destroyed, it can be walked here."
          />
        </Panel>
      ) : (
        <>
          {/* ---------------- Batch selector ---------------- */}
          <Panel title="Destruction batches" bodyClassName="p-0" className="mb-4">
            <ul className="divide-y">
              {batches.map((batch) => (
                <li key={batch.reference}>
                  <Link
                    href={`/dashboard/chain-of-custody?batch=${batch.reference}`}
                    className={cn(
                      "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50",
                      batch.reference === selected && "bg-accent/60",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "h-8 w-0.5 shrink-0 rounded-full",
                        batch.reference === selected ? "bg-brand" : "bg-transparent",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-[13px] font-medium">
                          {batch.reference}
                        </span>
                        <StatusBadge status={humanise(batch.status)} dot={false} />
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {formatDate(batch.destructionDate)}
                        {batch.batchReference ? ` · ${batch.batchReference}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-mono text-[13px] tabular-nums">
                        {formatKg(batch.destroyed)}
                        <span className="ml-1 text-[11px] text-muted-foreground">kg</span>
                      </span>
                      <span className="block text-[10px] text-muted-foreground">
                        destroyed
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          {chain ? <ChainDetail chain={chain} /> : null}
        </>
      )}
    </Page>
  );
}

function ChainDetail({
  chain,
}: {
  chain: NonNullable<Awaited<ReturnType<typeof custodyChain>>>;
}) {
  const shortfall = Math.round((chain.feed - chain.attributed) * 1000) / 1000;

  return (
    <>
      <div
        className={cn(
          "mb-4 flex items-start gap-3 rounded-xl border px-4 py-3",
          chain.complete
            ? "border-success/30 bg-success-muted"
            : "border-warning/30 bg-warning-muted",
        )}
      >
        {chain.complete ? (
          <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} />
        ) : (
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.5} />
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[13px] font-medium",
              chain.complete
                ? "text-success-foreground dark:text-success"
                : "text-warning-foreground dark:text-warning",
            )}
          >
            {chain.complete
              ? `Every kilogram of ${chain.reference} traces to a recovery event`
              : `${formatKg(Math.abs(shortfall))} kg of this batch does not trace to a recovery event`}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {chain.totalRecoveries} contributing{" "}
            {chain.totalRecoveries === 1 ? "recovery" : "recoveries"} across{" "}
            {chain.containers.length}{" "}
            {chain.containers.length === 1 ? "container" : "containers"} ·{" "}
            {formatKg(chain.attributed)} kg of {formatKg(chain.feed)} kg attributed
          </p>
        </div>
      </div>

      {/* ---------------- Batch summary ---------------- */}
      <div className="mb-4 grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
        <Metric label="Fed" value={chain.feed} detail={chain.facility ?? "—"} />
        <Metric
          label="Eligible"
          value={chain.eligible}
          detail={
            chain.feed > 0
              ? `${((chain.eligible / chain.feed) * 100).toFixed(1)}% of feed`
              : "—"
          }
        />
        <Metric
          label="Destroyed"
          value={chain.destroyed}
          detail={chain.certificateReference ?? "No certificate recorded"}
        />
      </div>

      {/* ---------------- The walk ---------------- */}
      {chain.containers.map((container) => (
        <Panel
          key={container.code}
          title={
            <span className="flex items-center gap-2">
              <Link
                href={`/dashboard/containers/${container.code}`}
                className="font-mono underline-offset-4 hover:underline"
              >
                {container.code}
              </Link>
              <ArrowRight className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
              <span className="text-muted-foreground">{chain.reference}</span>
            </span>
          }
          bodyClassName="p-0"
          className="mb-4"
          action={
            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
              {formatKg(container.fedQuantity)} kg fed
            </span>
          }
        >
          {container.recoveries.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Nothing traces back from this container"
                detail="No recovery event was reached walking the ledger backwards from this feed line."
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b">
                      {[
                        "Recovery",
                        "Recovered",
                        "Site",
                        "Technician",
                        "Refrigerant",
                        "Attributed",
                        "Evidence",
                      ].map((heading, i) => (
                        <th
                          key={heading}
                          className={cn(
                            "px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase",
                            i === 5 ? "text-right" : "text-left",
                          )}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {container.recoveries.map((recovery) => (
                      <tr key={recovery.reference} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/dashboard/recoveries/${recovery.reference}`}
                            className="font-mono text-[12px] font-medium underline-offset-4 hover:underline"
                          >
                            {recovery.reference}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                          {formatDate(recovery.recoveredAt)}
                        </td>
                        <td className="px-4 py-2.5">{recovery.site ?? "—"}</td>
                        <td className="px-4 py-2.5">{recovery.technician ?? "—"}</td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {recovery.refrigerant ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Quantity
                            value={Number(recovery.attributedQuantity)}
                            precise
                            className="font-mono text-[12px]"
                          />
                          <span className="ml-2 text-[10px] text-muted-foreground">
                            of {formatKg(Number(recovery.quantityRecovered))}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="flex items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-mono text-[11px]",
                                recovery.evidenceCount > 0
                                  ? "text-muted-foreground"
                                  : "text-warning",
                              )}
                              title="Evidence files"
                            >
                              <FileText className="size-3" strokeWidth={1.5} />
                              {recovery.evidenceCount}
                            </span>
                            <span
                              className={cn(
                                recovery.hasAttestation
                                  ? "text-success"
                                  : "text-warning",
                              )}
                              title={
                                recovery.hasAttestation
                                  ? "Technician attestation on file"
                                  : "No technician attestation"
                              }
                            >
                              <PenLine className="size-3" strokeWidth={1.5} />
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {container.unattributed > 0 ? (
                <p className="flex items-start gap-2 border-t px-4 py-3 text-[12px] text-warning">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
                  {formatKg(container.unattributed)} kg reached this container without a
                  recovery event behind it — an adjustment, or material whose origin was
                  never recorded.
                </p>
              ) : null}
            </>
          )}
        </Panel>
      ))}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Attribution through a mixed container is proportional by mass fraction. That is an
        assumption about mixing, not a measurement — which is exactly why an accepted
        laboratory analysis, not this apportionment, establishes the eligible mass of a
        destruction batch.
      </p>
    </>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <div className="bg-card px-4 py-4">
      <p className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums">
        {formatKg(value)}
        <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">kg</span>
      </p>
      <p className="mt-2 truncate text-[11px] text-muted-foreground">{detail}</p>
    </div>
  );
}
