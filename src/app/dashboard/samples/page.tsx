import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Page, PageHeader, Panel, LinkButton } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { ORGANISATIONS, SAMPLES, containerById } from "@/lib/data";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Samples & Labs" };

export default function SamplesPage() {
  return (
    <Page>
      <PageHeader
        title="Samples & laboratories"
        meta={`${SAMPLES.length} samples · composition determines the eligible mass of every destruction batch`}
        actions={
          <LinkButton href="/dashboard/samples">
            <Plus className="size-3.5" strokeWidth={1.75} />
            Register sample
          </LinkButton>
        }
      />

      <Panel bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b">
                {["Sample", "Source", "Collected", "Laboratory", "Method", "Status"].map(
                  (heading) => (
                    <th
                      key={heading}
                      className="px-4 py-2.5 text-left text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase"
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {SAMPLES.map((sample) => {
                const container = containerById.get(sample.containerId);
                const lab = ORGANISATIONS.find((o) => o.id === sample.laboratoryId);
                return (
                  <tr
                    key={sample.id}
                    className="border-b transition-colors last:border-b-0 hover:bg-accent/50"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/samples/${sample.reference}`}
                        className="font-mono text-[12px] font-medium underline-offset-4 hover:underline"
                      >
                        {sample.reference}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/containers/${container?.code}`}
                        className="font-mono text-[12px] underline-offset-4 hover:underline"
                      >
                        {container?.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {formatDate(sample.collectedAt)}
                    </td>
                    <td className="px-4 py-3">{lab?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {sample.method}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={sample.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  );
}
