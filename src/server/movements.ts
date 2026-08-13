import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { container, containerWeighing, materialEvent, materialMovement } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { addAll, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import type { ProjectAccess } from "@/lib/auth/session";
import { AuthorizationError } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/auth/permissions";
import { LedgerError, postMaterialEvent } from "./ledger";
import {
  blocksTransaction,
  loadToleranceBands,
  raiseException,
  severityFor,
  varianceDetail,
} from "./exceptions";

/**
 * Movement services — Phase 3.
 *
 * The ledger primitive in `ledger.ts` cannot express an unbalanced event: a movement
 * line debits its source `quantity + loss` and credits its destination `quantity`.
 * That is deliberate, and it makes **this** the layer where reconciliation lives,
 * because only here do two independent measurements exist — what the operator says
 * left the sources, and what the destination scale actually read.
 *
 * The gap between those two numbers is the whole point of the mass-balance engine.
 */

function assertCan(access: ProjectAccess, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, "movement.create")) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "movement.create"`,
    );
  }
}

/**
 * Splits `total` across `weights` so the parts sum to exactly `total`.
 *
 * Integer division loses a remainder of up to (n-1) grams. Dropping it would mean the
 * destination is credited less than it actually received, and the difference would
 * silently become phantom loss. The remainder is handed to the largest weight, which
 * is where it is least visible as a proportional distortion.
 */
function distribute(total: Decimal, weights: Decimal[]): Decimal[] {
  const weightTotal = addAll(weights);
  if (weightTotal === 0n) return weights.map(() => 0n);

  const parts = weights.map((w) => (total * w) / weightTotal);
  const remainder = total - addAll(parts);

  if (remainder !== 0n) {
    let largest = 0;
    for (let i = 1; i < weights.length; i += 1) {
      if (weights[i] > weights[largest]) largest = i;
    }
    parts[largest] += remainder;
  }

  return parts;
}

/**
 * A container that is out on a shipment may not be drawn on at origin (plan §8.9).
 *
 * The ledger primitive deliberately does not enforce this: receipt at destruction and
 * the destruction feed itself both legitimately source a dispatched container. The
 * rule belongs to the operator-facing paths, which are the ones that could otherwise
 * transfer refrigerant out of a cylinder that is physically on a lorry.
 */
async function assertSourcesOnSite(containerIds: string[]) {
  if (containerIds.length === 0) return;

  const rows = await db
    .select({ code: container.containerCode, status: container.status })
    .from(container)
    .where(inArray(container.id, containerIds));

  const away = rows.filter(
    (row) => row.status === "dispatched" || row.status === "in_transit",
  );

  if (away.length > 0) {
    throw new LedgerError(
      `${away.map((a) => a.code).join(", ")} ${away.length === 1 ? "is" : "are"} out on a shipment and cannot be drawn on`,
      "container_in_transit",
    );
  }
}

export type TransferSource = {
  containerId: string;
  /** What the operator says left this container. */
  quantity: string | number;
};

export type TransferInput = {
  access: ProjectAccess;
  projectId: string;
  occurredAt: Date;
  locationId?: string | null;
  notes?: string | null;
  sources: TransferSource[];
  destinationContainerId: string;
  /** What the destination scale actually read. May be less than the source total. */
  receivedQuantity: string | number;
  /**
   * Required when the variance exceeds tolerance. `record_loss` accepts the gap as a
   * genuine physical loss; `raise_exception` posts anyway and books it for
   * investigation. Neither is a default — plan §18 requires an explicit choice.
   */
  resolution?: "record_loss" | "raise_exception" | null;
  lossReason?: string | null;
};

export type TransferResult = {
  eventId: string;
  eventReference: string;
  variance: string;
  severity: string;
  exceptionReference?: string;
};

/**
 * N sources into one destination. Covers a plain transfer and a consolidation — they
 * differ only in how many sources there are.
 */
export async function postTransfer(input: TransferInput): Promise<TransferResult> {
  assertCan(input.access, input.projectId);

  if (input.sources.length === 0) {
    throw new LedgerError("A transfer needs at least one source", "no_sources");
  }

  const declared = input.sources.map((s) => parseDecimal(s.quantity));
  if (declared.some((q) => q <= 0n)) {
    throw new LedgerError("Every source quantity must be positive", "non_positive_source");
  }

  await assertSourcesOnSite(input.sources.map((s) => s.containerId));

  const sourceTotal = addAll(declared);
  const received = parseDecimal(input.receivedQuantity);

  if (received < 0n) {
    throw new LedgerError("Received quantity cannot be negative", "negative_received");
  }

  /* Mass cannot be created. If the destination gained more than the sources lost,
     a weight is wrong and posting it would corrupt the ledger. */
  if (received > sourceTotal) {
    throw new LedgerError(
      `Destination recorded ${formatDecimal(received)} kg but only ` +
        `${formatDecimal(sourceTotal)} kg left the sources. Mass cannot be created — ` +
        `check the weights.`,
      "received_exceeds_sources",
    );
  }

  const variance = sourceTotal - received;
  const bands = await loadToleranceBands(db, input.projectId, "transfer");
  const severity = severityFor(variance, bands);

  /* Above tolerance the operator must say what the gap is. Silently booking it as
     loss is exactly the "casual imbalance" the UX spec §18 says to prevent. */
  if (severity !== "informational" && !input.resolution) {
    throw new LedgerError(
      `Variance of ${formatDecimal(variance)} kg exceeds the ${formatDecimal(bands.tolerance)} kg ` +
        `tolerance. Correct the weights, record it as an approved loss, or raise an exception.`,
      "resolution_required",
    );
  }

  if (blocksTransaction(severity) && input.resolution !== "raise_exception") {
    throw new LedgerError(
      `Variance of ${formatDecimal(variance)} kg is too large to accept as a loss. ` +
        `It must be investigated as an exception.`,
      "variance_blocking",
    );
  }

  // Apportion what actually arrived across the sources, so each line's loss is its
  // own share of the shortfall rather than all of it landing on the first cylinder.
  const arrived = distribute(received, declared);
  const losses = declared.map((q, i) => q - arrived[i]);

  const event = await postMaterialEvent({
    access: input.access,
    eventType: input.sources.length > 1 ? "consolidation" : "transfer",
    occurredAt: input.occurredAt,
    locationId: input.locationId ?? null,
    notes: input.notes ?? null,
    lines: input.sources.map((s, i) => ({
      sourceContainerId: s.containerId,
      destinationContainerId: input.destinationContainerId,
      quantity: formatDecimal(arrived[i]),
      lossQuantity: formatDecimal(losses[i]),
      lossReason: losses[i] > 0n ? (input.lossReason ?? "Handling loss") : null,
    })),
  });

  let exceptionReference: string | undefined;

  if (severity !== "informational") {
    const [destination] = await db
      .select({ code: container.containerCode })
      .from(container)
      .where(eq(container.id, input.destinationContainerId))
      .limit(1);

    const raised = await raiseException(db, {
      projectId: input.projectId,
      exceptionType: "Transfer discrepancy",
      severity,
      entityType: "material_event",
      entityId: event.id,
      entityLabel: `Movement ${event.eventReference}`,
      description:
        `Sources released ${formatDecimal(sourceTotal)} kg but ${destination?.code ?? "the destination"} ` +
        `received ${formatDecimal(received)} kg. The ${formatDecimal(variance)} kg difference exceeds ` +
        `the configured transfer tolerance.`,
      detail: varianceDetail({
        expected: sourceTotal,
        measured: received,
        variance: -variance,
        tolerance: bands.tolerance,
      }),
      actor: { id: input.access.user.id, label: input.access.user.name },
    });
    exceptionReference = raised.exceptionReference;
  }

  return {
    eventId: event.id,
    eventReference: event.eventReference,
    variance: formatDecimal(variance),
    severity,
    exceptionReference,
  };
}

export type SplitInput = {
  access: ProjectAccess;
  projectId: string;
  occurredAt: Date;
  locationId?: string | null;
  notes?: string | null;
  sourceContainerId: string;
  destinations: { containerId: string; quantity: string | number }[];
  /** Material removed from the source that did not reach any destination. */
  lossQuantity?: string | number | null;
  lossReason?: string | null;
};

/** One source into N destinations (plan §7.4). */
export async function postSplit(input: SplitInput): Promise<TransferResult> {
  assertCan(input.access, input.projectId);

  if (input.destinations.length === 0) {
    throw new LedgerError("A split needs at least one destination", "no_destinations");
  }

  const amounts = input.destinations.map((d) => parseDecimal(d.quantity));
  if (amounts.some((q) => q <= 0n)) {
    throw new LedgerError("Every destination quantity must be positive", "non_positive_destination");
  }

  await assertSourcesOnSite([input.sourceContainerId]);

  const loss = parseDecimal(input.lossQuantity ?? 0);
  const bands = await loadToleranceBands(db, input.projectId, "transfer");
  const severity = severityFor(loss, bands);

  if (blocksTransaction(severity)) {
    throw new LedgerError(
      `A recorded loss of ${formatDecimal(loss)} kg on a split is too large to accept without investigation.`,
      "variance_blocking",
    );
  }

  /* The loss belongs to the source, so it is charged to the first line only —
     spreading it would imply each destination lost some of what it received. */
  const event = await postMaterialEvent({
    access: input.access,
    eventType: "split",
    occurredAt: input.occurredAt,
    locationId: input.locationId ?? null,
    notes: input.notes ?? null,
    lines: input.destinations.map((d, i) => ({
      sourceContainerId: input.sourceContainerId,
      destinationContainerId: d.containerId,
      quantity: formatDecimal(amounts[i]),
      lossQuantity: i === 0 ? formatDecimal(loss) : "0",
      lossReason: i === 0 && loss > 0n ? (input.lossReason ?? "Handling loss") : null,
    })),
  });

  return {
    eventId: event.id,
    eventReference: event.eventReference,
    variance: formatDecimal(loss),
    severity,
  };
}

export type ReceiptInput = {
  access: ProjectAccess;
  projectId: string;
  containerId: string;
  occurredAt: Date;
  locationId?: string | null;
  grossWeight: string | number;
  tareWeight: string | number;
  scaleReference?: string | null;
  scaleCalibrationReference?: string | null;
  notes?: string | null;
};

export type ReceiptResult = {
  measuredNet: string;
  expected: string;
  variance: string;
  severity: string;
  eventId?: string;
  exceptionReference?: string;
};

/**
 * Facility receipt — plan §8.5.
 *
 * The measured net is compared against the balance the ledger already expects. A
 * shortfall is booked as a loss adjustment against the container; it must never
 * silently overwrite the recovery quantities that produced the expectation, because
 * those are the technician's attested claims.
 */
export async function recordReceipt(input: ReceiptInput): Promise<ReceiptResult> {
  assertCan(input.access, input.projectId);

  const gross = parseDecimal(input.grossWeight);
  const tare = parseDecimal(input.tareWeight);
  const measuredNet = gross - tare;

  if (measuredNet < 0n) {
    throw new LedgerError(
      `Gross weight ${formatDecimal(gross)} kg is below the tare of ${formatDecimal(tare)} kg`,
      "net_negative",
    );
  }

  const expectedRow = await db.execute(
    `SELECT container_balance('${input.containerId}'::uuid) AS b` as never,
  );
  const expected = parseDecimal(
    (expectedRow.rows[0] as { b: string | null }).b ?? "0",
  );

  const variance = expected - measuredNet;
  const bands = await loadToleranceBands(db, input.projectId, "receipt");
  const severity = severityFor(variance, bands);

  const [target] = await db
    .select({ code: container.containerCode })
    .from(container)
    .where(eq(container.id, input.containerId))
    .limit(1);

  /* Record the weighing regardless — the measurement is evidence whether or not it
     agrees with the ledger. */
  let eventId: string | undefined;

  if (variance !== 0n) {
    if (variance < 0n) {
      /* The cylinder holds MORE than the ledger knows about. That is unattributed
         material: it has no recovery event behind it, so it cannot simply be added.
         Raise it and leave the ledger alone. */
      await raiseException(db, {
        projectId: input.projectId,
        exceptionType: "Unattributed material at receipt",
        severity: severity === "informational" ? "warning" : severity,
        entityType: "container",
        entityId: input.containerId,
        entityLabel: `Container ${target?.code ?? ""}`.trim(),
        description:
          `Measured net of ${formatDecimal(measuredNet)} kg exceeds the ledger balance of ` +
          `${formatDecimal(expected)} kg. The surplus has no recovery event behind it and has ` +
          `not been added to inventory.`,
        detail: varianceDetail({
          expected,
          measured: measuredNet,
          variance: -variance,
          tolerance: bands.tolerance,
        }),
        actor: { id: input.access.user.id, label: input.access.user.name },
      });
    } else {
      // Shortfall: book it as a loss so the ledger matches the scale.
      const event = await postMaterialEvent({
        access: input.access,
        eventType: "receipt",
        occurredAt: input.occurredAt,
        locationId: input.locationId ?? null,
        notes:
          input.notes ??
          `Receipt shortfall against declared contents at ${target?.code ?? "facility"}`,
        lines: [
          {
            sourceContainerId: input.containerId,
            destinationContainerId: null,
            quantity: formatDecimal(variance),
            lossQuantity: "0",
            lossReason: "Receipt shortfall against declared recoveries",
          },
        ],
      });
      eventId = event.id;
    }
  }

  await db.insert(containerWeighing).values({
    containerId: input.containerId,
    eventId: eventId ?? null,
    grossWeight: formatDecimal(gross),
    tareWeight: formatDecimal(tare),
    calculatedNetWeight: formatDecimal(measuredNet),
    scaleReference: input.scaleReference ?? null,
    scaleCalibrationReference: input.scaleCalibrationReference ?? null,
    measuredAt: input.occurredAt,
    measuredBy: input.access.user.id,
    measuredByName: input.access.user.name,
  });

  let exceptionReference: string | undefined;

  if (variance > 0n && severity !== "informational") {
    const raised = await raiseException(db, {
      projectId: input.projectId,
      exceptionType: "Receipt discrepancy",
      severity,
      entityType: "container",
      entityId: input.containerId,
      entityLabel: `Container ${target?.code ?? ""}`.trim(),
      description:
        `Measured net contents of ${formatDecimal(measuredNet)} kg fall ${formatDecimal(variance)} kg ` +
        `below the ${formatDecimal(expected)} kg the ledger expected from accepted recovery events.`,
      detail: varianceDetail({
        expected,
        measured: measuredNet,
        variance: -variance,
        tolerance: bands.tolerance,
      }),
      actor: { id: input.access.user.id, label: input.access.user.name },
    });
    exceptionReference = raised.exceptionReference;
  }

  return {
    measuredNet: formatDecimal(measuredNet),
    expected: formatDecimal(expected),
    variance: formatDecimal(variance),
    severity,
    eventId,
    exceptionReference,
  };
}

/**
 * Controlled reversal — plan §8.6, REQ-40.
 *
 * The original event is never touched. A new event with the inverse lines is posted
 * and linked back, so the audit trail shows a compensating entry rather than an edit.
 */
export async function reverseEvent(
  access: ProjectAccess,
  projectId: string,
  eventId: string,
  reason: string,
) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, "movement.reverse")) {
    throw new AuthorizationError(
      `Role "${access.role}" does not hold "movement.reverse"`,
    );
  }
  if (!reason || reason.trim().length < 10) {
    throw new LedgerError(
      "A reversal requires a substantive reason — it is a material correction",
      "reason_required",
    );
  }

  const [original] = await db
    .select()
    .from(materialEvent)
    .where(eq(materialEvent.id, eventId))
    .limit(1);

  if (!original) throw new LedgerError("Unknown event", "not_found");
  if (original.status !== "posted") {
    throw new LedgerError("Only a posted event can be reversed", "not_posted");
  }
  if (original.projectId !== projectId) {
    throw new AuthorizationError("Event belongs to a different project");
  }

  const lines = await db
    .select()
    .from(materialMovement)
    .where(eq(materialMovement.eventId, eventId));

  const reversal = await postMaterialEvent({
    access,
    eventType: "correction",
    occurredAt: new Date(),
    reversesEventId: eventId,
    notes: `Reversal of ${original.eventReference}: ${reason}`,
    /*
     * Each line's ends are swapped, restoring the transferred quantity to the
     * original source.
     *
     * A recorded loss is deliberately NOT restored. The original debited its source
     * `quantity + loss`; giving the loss back would require mass to re-enter from
     * the LOSS account, and a line with no source is counted as *recovered* by
     * `project_unaccounted_mass()` — so "un-losing" here would quietly inflate the
     * project's recovered total.
     *
     * Reversing a transfer does not un-lose refrigerant that physically escaped. If
     * the loss itself was mis-recorded, that is a separate adjustment with its own
     * reason. Asserted by test L-10b.
     */
    lines: lines.map((line) => ({
      sourceContainerId: line.destinationContainerId,
      destinationContainerId: line.sourceContainerId,
      quantity: line.quantity,
      lossQuantity: "0",
      lossReason: null,
    })),
  });

  await recordAudit(db, {
    projectId,
    actor: { id: access.user.id, label: access.user.name },
    action: "movement.reverse",
    entityType: "material_event",
    entityId: eventId,
    previousValue: { reference: original.eventReference },
    newValue: { reversedBy: reversal.eventReference },
    reason,
  });

  return reversal;
}
