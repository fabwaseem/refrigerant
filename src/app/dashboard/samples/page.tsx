import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { SamplesTable, type SampleRow } from "./samples-table";
import { requireDashboardContext } from "@/server/context";
import {
  countAnalysesAwaitingReview,
  listSamples,
} from "@/server/queries/samples";
import { roleHasPermission } from "@/lib/auth/permissions";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "Samples & Labs" };

/** Live data — composition determines the eligible mass of every destruction batch. */
export default async function SamplesPage() {
  const { activeProject, role } = await requireDashboardContext();
  const [samples, awaitingReview] = await Promise.all([
    listSamples(activeProject.id),
    countAnalysesAwaitingReview(activeProject.id),
  ]);

  const rows: SampleRow[] = samples.map((s) => ({
    reference: s.reference,
    container: s.containerCode ?? "—",
    sampledAt: s.sampledAt,
    laboratory: s.laboratory ?? "Not yet assigned",
    method: s.method ?? "—",
    seal: s.seal ?? "—",
    status: humanise(s.status),
    effectiveGwp: s.effectiveGwp,
    eligibleMassPercent: s.eligibleMassPercent,
    confirmed: s.analysisStatus === "accepted",
  }));

  return (
    <Page>
      <PageHeader
        title="Samples & laboratories"
        meta={
          samples.length === 0 ? (
            "No samples registered yet"
          ) : (
            <>
              {samples.length} samples
              {awaitingReview > 0
                ? ` · ${awaitingReview} ${awaitingReview === 1 ? "result" : "results"} awaiting review`
                : ""}{" "}
              · composition determines the eligible mass of every destruction batch
            </>
          )
        }
        actions={
          roleHasPermission(role, "sample.create") ? (
            <LinkButton href="/dashboard/samples/new">
              <Plus className="size-3.5" strokeWidth={1.75} />
              Register sample
            </LinkButton>
          ) : undefined
        }
      />
      <SamplesTable rows={rows} />
    </Page>
  );
}
