import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { ExceptionsTable, type ExceptionTableRow } from "./exceptions-table";
import { requireDashboardContext } from "@/server/context";
import { listExceptions } from "@/server/queries/periods";
import { humanise } from "@/lib/labels";

export const metadata: Metadata = { title: "Exceptions" };

/** Live data — the queue that decides whether a reporting period may close. */
export default async function ExceptionsPage() {
  const { activeProject } = await requireDashboardContext();
  const exceptions = await listExceptions(activeProject.id);

  const rows: ExceptionTableRow[] = exceptions.map((e) => ({
    reference: e.reference,
    exceptionType: e.exceptionType,
    severity: humanise(e.severity),
    entity: e.entityLabel,
    description: e.description,
    detected: e.detectedAt,
    assignedTo: e.assignedToName ?? "Unassigned",
    status: humanise(e.status),
    blocksLock: e.blocksPeriodLock,
  }));

  const open = exceptions.filter((e) => e.status !== "resolved");
  const blocking = exceptions.filter((e) => e.blocksPeriodLock);

  return (
    <Page>
      <PageHeader
        title="Exceptions"
        meta={
          exceptions.length === 0 ? (
            "No exceptions raised — every measurement has agreed within tolerance"
          ) : (
            <>
              {open.length} open of {exceptions.length}
              {blocking.length > 0
                ? ` · ${blocking.length} ${blocking.length === 1 ? "is" : "are"} blocking the period lock`
                : " · none blocking the period lock"}
            </>
          )
        }
      />
      <ExceptionsTable rows={rows} />
    </Page>
  );
}
