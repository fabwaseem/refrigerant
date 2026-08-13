import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/dashboard/page-shell";
import { TransferBuilder, type ContainerOption } from "./transfer-builder";
import { CONTAINERS, PROJECT, containerBalance } from "@/lib/data";

export const metadata: Metadata = { title: "New transfer" };

export default function NewTransferPage() {
  const containers: ContainerOption[] = CONTAINERS.map((c) => ({
    id: c.id,
    code: c.code,
    containerType: c.containerType,
    balance: containerBalance(c.id),
    capacity: c.capacity,
    location: c.location !== "—" ? c.location : "Field",
  })).sort((a, b) => a.code.localeCompare(b.code));

  return (
    <Page>
      <PageHeader
        backHref="/dashboard/movements"
        backLabel="Movements"
        title="New transfer"
        meta="Consolidate, split or move refrigerant between containers"
      />
      <TransferBuilder
        containers={containers}
        transferTolerance={PROJECT.tolerances.transferKg}
      />
    </Page>
  );
}
