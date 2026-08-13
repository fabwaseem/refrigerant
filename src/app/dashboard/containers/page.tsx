import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { Page, PageHeader, LinkButton } from "@/components/dashboard/page-shell";
import { ContainersTable, type ContainerRow } from "./containers-table";
import {
  CONTAINERS,
  EXCEPTIONS,
  TOTAL_IN_INVENTORY,
  containerBalance,
  containerComposition,
} from "@/lib/data";
import { formatKg } from "@/lib/format";

export const metadata: Metadata = { title: "Containers" };

export default function ContainersPage() {
  const flagged = new Set(
    EXCEPTIONS.filter(
      (e) => e.status !== "Resolved" && e.entityType === "Container",
    ).map((e) => e.entityId),
  );

  const rows: ContainerRow[] = CONTAINERS.map((container) => {
    const balance = containerBalance(container.id);
    const composition = containerComposition(container.id);
    const refrigerant =
      composition.length === 0
        ? "—"
        : composition.length === 1
          ? composition[0].code
          : "Mixed";

    return {
      code: container.code,
      containerType: container.containerType,
      location:
        container.location !== "—"
          ? container.location
          : balance > 0
            ? "Al Quoz Aggregation Facility"
            : "Field",
      refrigerant,
      balance,
      capacity: container.capacity,
      status: flagged.has(container.code)
        ? "Exception"
        : balance <= 0
          ? "Empty"
          : container.status,
      labConfirmed: container.labConfirmed,
    };
  });

  return (
    <Page>
      <PageHeader
        title="Containers"
        meta={
          <>
            {CONTAINERS.length} registered containers ·{" "}
            {formatKg(TOTAL_IN_INVENTORY)} kg currently held
          </>
        }
        actions={
          <LinkButton href="/dashboard/containers">
            <Plus className="size-3.5" strokeWidth={1.75} />
            Register container
          </LinkButton>
        }
      />
      <ContainersTable rows={rows} />
    </Page>
  );
}
