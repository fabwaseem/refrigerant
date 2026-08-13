import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  container,
  destructionFacility,
  evidenceFile,
  projectConfig,
  shipment,
  shipmentLine,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { abs, addAll, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { postMaterialEvent } from "./ledger";
import { blocksTransaction, raiseException, severityFor, varianceDetail } from "./exceptions";

/**
 * Shipment to a destruction facility — Phase 5, workflow W8.
 *
 *   draft ──dispatch──▶ in_transit ──receive──▶ received ──▶ closed
 *
 * A dispatch moves **custody, not mass**. The refrigerant is still in the same
 * cylinders, so nothing is debited: what changes is that those cylinders may no longer
 * be drawn on at origin. Recording a dispatch as a transfer would invent a phantom
 * container for the lorry and then have to reconcile it.
 *
 * The mass event happens at the far end. A load that leaves at 240 kg and arrives at
 * 239.2 kg lost 0.8 kg in transit, and that is a real loss against the containers.
 */

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

export class ShipmentError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "ShipmentError";
  }
}

export type CreateShipmentInput = {
  projectId: string;
  destinationFacilityId: string;
  originOrganisationId?: string | null;
  transporterOrganisationId?: string | null;
  containerIds: string[];
  transportDocumentReference?: string | null;
  vehicleReference?: string | null;
  notes?: string | null;
};

/**
 * Creates a draft shipment.
 *
 * Dispatch net weights are taken from the ledger rather than typed: at the moment of
 * loading, what the container holds is exactly what the ledger says it holds, and
 * asking an operator to re-key it only creates a second number that can disagree.
 * The independent measurement that matters comes at receipt.
 */
export async function createShipment(access: ProjectAccess, input: CreateShipmentInput) {
  assertCan(access, "shipment.create", input.projectId);

  if (input.containerIds.length === 0) {
    throw new ShipmentError("A shipment needs at least one container", "no_containers");
  }
  if (new Set(input.containerIds).size !== input.containerIds.length) {
    throw new ShipmentError("The same container is listed twice", "duplicate_container");
  }

  const [facility] = await db
    .select()
    .from(destructionFacility)
    .where(eq(destructionFacility.id, input.destinationFacilityId))
    .limit(1);

  if (!facility) throw new ShipmentError("Unknown destination facility", "unknown_facility");
  if (facility.status !== "active") {
    throw new ShipmentError(
      `${facility.facilityName} is ${facility.status} and cannot receive shipments`,
      "facility_inactive",
    );
  }

  const containers = await db
    .select({
      id: container.id,
      code: container.containerCode,
      projectId: container.projectId,
      status: container.status,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(inArray(container.id, input.containerIds));

  if (containers.length !== input.containerIds.length) {
    throw new ShipmentError("One or more containers do not exist", "unknown_container");
  }

  for (const row of containers) {
    if (row.projectId !== input.projectId) {
      throw new ShipmentError(
        `Container ${row.code} belongs to a different project`,
        "container_wrong_project",
      );
    }
    if (row.status === "dispatched" || row.status === "in_transit") {
      throw new ShipmentError(
        `Container ${row.code} is already out on another shipment`,
        "container_in_transit",
      );
    }
    if (parseDecimal(row.balance) <= 0n) {
      throw new ShipmentError(
        `Container ${row.code} is empty — there is nothing to ship`,
        "container_empty",
      );
    }
  }

  return db.transaction(async (tx) => {
    const [{ reference }] = (
      await tx.execute(sql`SELECT next_reference(${input.projectId}::uuid, 'SH') AS reference`)
    ).rows as unknown as { reference: string }[];

    const [row] = await tx
      .insert(shipment)
      .values({
        shipmentReference: reference,
        projectId: input.projectId,
        originOrganisationId: input.originOrganisationId ?? null,
        destinationFacilityId: input.destinationFacilityId,
        transporterOrganisationId: input.transporterOrganisationId ?? null,
        transportDocumentReference: input.transportDocumentReference ?? null,
        vehicleReference: input.vehicleReference ?? null,
        notes: input.notes ?? null,
        status: "draft",
        createdBy: access.user.id,
      })
      .returning();

    await tx.insert(shipmentLine).values(
      containers.map((c) => ({
        shipmentId: row.id,
        containerId: c.id,
        dispatchNetWeight: formatDecimal(parseDecimal(c.balance)),
      })),
    );

    await recordAudit(tx, {
      projectId: input.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "shipment.create",
      entityType: "shipment",
      entityId: row.id,
      newValue: {
        reference,
        facility: facility.facilityName,
        containers: containers.map((c) => c.code),
        netTotal: formatDecimal(addAll(containers.map((c) => parseDecimal(c.balance)))),
      },
    });

    return row;
  });
}

/**
 * Dispatch. Marks the containers as gone so they cannot be drawn on at origin while
 * the lorry is in motion (plan §8.9) — the check that makes that stick lives in the
 * movement services.
 */
export async function dispatchShipment(
  access: ProjectAccess,
  shipmentId: string,
  input: { dispatchDate: Date; transportDocumentReference?: string | null; vehicleReference?: string | null },
) {
  const record = await loadShipment(shipmentId);
  assertCan(access, "shipment.dispatch", record.projectId);

  if (record.status !== "draft") {
    throw new ShipmentError(
      `A shipment in state "${record.status}" cannot be dispatched`,
      "invalid_transition",
    );
  }

  const documentReference =
    input.transportDocumentReference ?? record.transportDocumentReference;

  if (!documentReference?.trim()) {
    throw new ShipmentError(
      "A transport document reference is required before dispatch — it is what the load travels under",
      "transport_document_required",
    );
  }

  const lines = await db
    .select({ containerId: shipmentLine.containerId })
    .from(shipmentLine)
    .where(eq(shipmentLine.shipmentId, shipmentId));

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(shipment)
      .set({
        status: "in_transit",
        dispatchDate: input.dispatchDate,
        transportDocumentReference: documentReference,
        vehicleReference: input.vehicleReference ?? record.vehicleReference,
      })
      .where(eq(shipment.id, shipmentId))
      .returning();

    await tx
      .update(container)
      .set({ status: "dispatched" })
      .where(
        inArray(
          container.id,
          lines.map((l) => l.containerId),
        ),
      );

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "shipment.dispatch",
      entityType: "shipment",
      entityId: shipmentId,
      previousValue: { status: record.status },
      newValue: {
        status: "in_transit",
        transportDocument: documentReference,
        dispatchedAt: input.dispatchDate.toISOString(),
      },
    });

    return row;
  });
}

export type ReceiveShipmentInput = {
  receiptDate: Date;
  /** What the destination scale read, per container. */
  lines: { containerId: string; receivedNetWeight: string | number; receivedGrossWeight?: string | number | null }[];
  resolution?: "record_loss" | "raise_exception" | null;
  lossReason?: string | null;
};

export type ReceiveShipmentResult = {
  shipmentReference: string;
  dispatched: string;
  received: string;
  variance: string;
  severity: string;
  eventId?: string;
  exceptionReference?: string;
};

/**
 * Receipt at the destruction facility — REQ-62.
 *
 * This is where the second, independent measurement finally exists. Any shortfall is
 * a genuine in-transit loss, booked against the containers it actually left; a surplus
 * is not added, for the same reason a surplus at facility receipt is not (there is no
 * recovery event behind it).
 *
 * The tolerance here is a **percentage** of the load rather than a flat mass, because
 * a 0.3 kg discrepancy means something very different on a 5 kg cylinder than on a
 * 900 kg tanker.
 */
export async function receiveShipment(
  access: ProjectAccess,
  shipmentId: string,
  input: ReceiveShipmentInput,
): Promise<ReceiveShipmentResult> {
  const record = await loadShipment(shipmentId);
  assertCan(access, "shipment.receive", record.projectId);

  if (record.status !== "in_transit") {
    throw new ShipmentError(
      `A shipment in state "${record.status}" cannot be received`,
      "invalid_transition",
    );
  }

  await assertTransportDocument(record.projectId, shipmentId, record.transportDocumentReference);

  const lines = await db
    .select({
      id: shipmentLine.id,
      containerId: shipmentLine.containerId,
      code: container.containerCode,
      dispatchNetWeight: shipmentLine.dispatchNetWeight,
    })
    .from(shipmentLine)
    .innerJoin(container, eq(container.id, shipmentLine.containerId))
    .where(eq(shipmentLine.shipmentId, shipmentId));

  const measuredByContainer = new Map(
    input.lines.map((l) => [l.containerId, parseDecimal(l.receivedNetWeight)]),
  );

  const missing = lines.filter((l) => !measuredByContainer.has(l.containerId));
  if (missing.length > 0) {
    throw new ShipmentError(
      `Every container must be weighed at receipt. Missing: ${missing.map((m) => m.code).join(", ")}`,
      "incomplete_weighing",
    );
  }

  const shortfalls: { containerId: string; code: string; amount: Decimal }[] = [];
  const surpluses: { code: string; amount: Decimal }[] = [];

  for (const line of lines) {
    const dispatched = parseDecimal(line.dispatchNetWeight);
    const received = measuredByContainer.get(line.containerId)!;

    if (received < 0n) {
      throw new ShipmentError(
        `${line.code} cannot have a negative received weight`,
        "negative_received",
      );
    }

    const delta = dispatched - received;
    if (delta > 0n) shortfalls.push({ containerId: line.containerId, code: line.code, amount: delta });
    else if (delta < 0n) surpluses.push({ code: line.code, amount: -delta });
  }

  const dispatchedTotal = addAll(lines.map((l) => parseDecimal(l.dispatchNetWeight)));
  const receivedTotal = addAll([...measuredByContainer.values()]);
  const variance = dispatchedTotal - receivedTotal;

  const [config] = await db
    .select({
      percent: projectConfig.toleranceShipmentPercent,
      material: projectConfig.severityMaterialMultiplier,
      blocking: projectConfig.severityBlockingMultiplier,
    })
    .from(projectConfig)
    .where(eq(projectConfig.projectId, record.projectId))
    .limit(1);

  /* Percentage of the dispatched load, converted into the same fixed-point mass the
     rest of the ledger uses so the comparison never touches a float. */
  const percent = parseDecimal(config?.percent ?? "0.250");
  const tolerance = (dispatchedTotal * percent) / 100000n;

  const bands = {
    tolerance,
    materialMultiplier: Number(config?.material ?? "2"),
    blockingMultiplier: Number(config?.blocking ?? "5"),
  };
  const severity = severityFor(variance, bands);

  if (severity !== "informational" && !input.resolution) {
    throw new ShipmentError(
      `The load is ${formatDecimal(abs(variance))} kg lighter than dispatched, beyond the ` +
        `${formatDecimal(tolerance)} kg tolerance for a ${formatDecimal(dispatchedTotal)} kg load. ` +
        `Re-weigh, accept it as an in-transit loss, or raise an exception.`,
      "resolution_required",
    );
  }

  if (blocksTransaction(severity) && input.resolution !== "raise_exception") {
    throw new ShipmentError(
      `A ${formatDecimal(abs(variance))} kg discrepancy on this load is too large to accept as a loss. ` +
        `It must be investigated.`,
      "variance_blocking",
    );
  }

  /* Book the shortfall against the containers it actually left, not spread evenly —
     the per-container weights are measurements, not an allocation. */
  let eventId: string | undefined;
  if (shortfalls.length > 0) {
    const event = await postMaterialEvent({
      access,
      eventType: "receipt_at_destruction",
      occurredAt: input.receiptDate,
      sourceReference: record.shipmentReference,
      notes:
        input.lossReason ??
        `In-transit shortfall on ${record.shipmentReference}`,
      lines: shortfalls.map((s) => ({
        sourceContainerId: s.containerId,
        destinationContainerId: null,
        quantity: formatDecimal(s.amount),
        lossQuantity: "0",
        lossReason: input.lossReason ?? "In-transit loss",
      })),
    });
    eventId = event.id;
  }

  const result = await db.transaction(async (tx) => {
    for (const line of lines) {
      const received = measuredByContainer.get(line.containerId)!;
      const gross = input.lines.find((l) => l.containerId === line.containerId)?.receivedGrossWeight;

      await tx
        .update(shipmentLine)
        .set({
          receivedNetWeight: formatDecimal(received),
          receivedGrossWeight: gross != null ? formatDecimal(parseDecimal(gross)) : null,
        })
        .where(eq(shipmentLine.id, line.id));
    }

    const [row] = await tx
      .update(shipment)
      .set({ status: "received", receiptDate: input.receiptDate })
      .where(eq(shipment.id, shipmentId))
      .returning();

    await tx
      .update(container)
      .set({ status: "at_destruction" })
      .where(
        inArray(
          container.id,
          lines.map((l) => l.containerId),
        ),
      );

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "shipment.receive",
      entityType: "shipment",
      entityId: shipmentId,
      previousValue: { status: record.status },
      newValue: {
        status: "received",
        dispatched: formatDecimal(dispatchedTotal),
        received: formatDecimal(receivedTotal),
        variance: formatDecimal(variance),
      },
      reason: input.lossReason ?? null,
    });

    return row;
  });

  let exceptionReference: string | undefined;

  if (severity !== "informational") {
    const raised = await raiseException(db, {
      projectId: record.projectId,
      exceptionType: "Shipment discrepancy",
      severity,
      entityType: "shipment",
      entityId: shipmentId,
      entityLabel: `Shipment ${record.shipmentReference}`,
      description:
        `${formatDecimal(dispatchedTotal)} kg was dispatched but ${formatDecimal(receivedTotal)} kg ` +
        `arrived. The ${formatDecimal(abs(variance))} kg difference exceeds the ` +
        `${formatDecimal(percent)}% tolerance for this load.`,
      detail: varianceDetail({
        expected: dispatchedTotal,
        measured: receivedTotal,
        variance: -variance,
        tolerance,
      }),
      actor: { id: access.user.id, label: access.user.name },
    });
    exceptionReference = raised.exceptionReference;
  }

  /* A container that arrived heavier than it left has material with no recovery event
     behind it. Flagged, never added — the same rule as a surplus at facility receipt. */
  if (surpluses.length > 0) {
    await raiseException(db, {
      projectId: record.projectId,
      exceptionType: "Unattributed material in transit",
      severity: severity === "informational" ? "warning" : severity,
      entityType: "shipment",
      entityId: shipmentId,
      entityLabel: `Shipment ${record.shipmentReference}`,
      description:
        `${surpluses.map((s) => `${s.code} arrived ${formatDecimal(s.amount)} kg heavier than it left`).join("; ")}. ` +
        `The surplus has no recovery event behind it and has not been added to inventory.`,
      actor: { id: access.user.id, label: access.user.name },
    });
  }

  return {
    shipmentReference: result.shipmentReference,
    dispatched: formatDecimal(dispatchedTotal),
    received: formatDecimal(receivedTotal),
    variance: formatDecimal(variance),
    severity,
    eventId,
    exceptionReference,
  };
}

/* -------------------------------------------------------------------------- */

async function loadShipment(id: string) {
  const [row] = await db.select().from(shipment).where(eq(shipment.id, id)).limit(1);
  if (!row) throw new ShipmentError("Unknown shipment", "not_found");
  return row;
}

/** REQ-63 — the transport document must be on file before receipt is confirmed. */
async function assertTransportDocument(
  projectId: string,
  shipmentId: string,
  reference: string | null,
) {
  if (reference?.trim()) return;

  const [attached] = await db
    .select({ id: evidenceFile.id })
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.projectId, projectId),
        eq(evidenceFile.entityType, "shipment"),
        eq(evidenceFile.entityId, shipmentId),
        eq(evidenceFile.status, "active"),
      ),
    )
    .limit(1);

  if (!attached) {
    throw new ShipmentError(
      "The transport document must be recorded before receipt can be confirmed",
      "transport_document_required",
    );
  }
}
