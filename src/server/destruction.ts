import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  container,
  destructionEvent,
  destructionFacility,
  evidenceFile,
  labAnalysis,
  materialEvent,
  sample,
  shipment,
  shipmentLine,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { addAll, formatDecimal, parseDecimal, type Decimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { postMaterialEvent } from "./ledger";

/**
 * Destruction — Phase 5, workflow W8.
 *
 *   draft ──▶ pending_certificate ──▶ approved ──lock──▶ locked
 *
 * This is where refrigerant leaves the system for good, and it is the only place a
 * project earns anything. Both facts argue for the same thing: the numbers here are
 * derived from evidence that already exists — the feed comes from the ledger, the
 * eligible fraction from an accepted laboratory analysis — rather than typed in by
 * whoever is filling the form.
 *
 * `destroyed ≤ eligible ≤ feed` is enforced by CHECK constraints as well as here
 * (REQ-65), because it is the one inequality that decides how many credits exist.
 */

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

export class DestructionError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "DestructionError";
  }
}

export type CreateDestructionInput = {
  projectId: string;
  destructionFacilityId: string;
  shipmentId?: string | null;
  /** The accepted analysis that establishes the eligible fraction (REQ-55). */
  labAnalysisId?: string | null;
  destructionDate: Date;
  batchReference?: string | null;
  /** Containers emptied into the destruction unit. */
  containerIds: string[];
};

/**
 * Creates the destruction event and posts the feed.
 *
 * The feed is every container's **entire** balance: a destruction unit is not a
 * container you can partially decant into and read back. Anything left behind would
 * have to be pumped out first, which is a transfer, and would be recorded as one.
 */
export async function createDestruction(
  access: ProjectAccess,
  input: CreateDestructionInput,
) {
  assertCan(access, "destruction.create", input.projectId);

  if (input.containerIds.length === 0) {
    throw new DestructionError(
      "A destruction event needs at least one container to feed",
      "no_containers",
    );
  }

  const facility = await loadFacility(input.destructionFacilityId);
  assertPermitValid(facility, input.destructionDate);

  const containers = await db
    .select({
      id: container.id,
      code: container.containerCode,
      projectId: container.projectId,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(inArray(container.id, input.containerIds));

  if (containers.length !== new Set(input.containerIds).size) {
    throw new DestructionError("One or more containers do not exist", "unknown_container");
  }

  for (const row of containers) {
    if (row.projectId !== input.projectId) {
      throw new DestructionError(
        `Container ${row.code} belongs to a different project`,
        "container_wrong_project",
      );
    }
    if (parseDecimal(row.balance) <= 0n) {
      throw new DestructionError(
        `Container ${row.code} is empty — there is nothing to destroy`,
        "container_empty",
      );
    }
  }

  const feed = addAll(containers.map((c) => parseDecimal(c.balance)));
  const eligibleFraction = await resolveEligibleFraction(input.labAnalysisId ?? null, input.projectId);
  const eligible = (feed * eligibleFraction) / 100000n;

  if (input.shipmentId) {
    await assertShipmentReceived(input.shipmentId, input.projectId);
  }

  /* Posted before the row is written: if the feed cannot be taken — a period is
     locked, a container is short — no destruction record should exist claiming it. */
  const event = await postMaterialEvent({
    access,
    eventType: "destruction_feed",
    occurredAt: input.destructionDate,
    notes: `Fed to destruction at ${facility.facilityName}`,
    lines: containers.map((c) => ({
      sourceContainerId: c.id,
      destinationContainerId: null,
      quantity: formatDecimal(parseDecimal(c.balance)),
      lossQuantity: "0",
      lossReason: null,
    })),
  });

  return db.transaction(async (tx) => {
    const [{ reference }] = (
      await tx.execute(sql`SELECT next_reference(${input.projectId}::uuid, 'D') AS reference`)
    ).rows as unknown as { reference: string }[];

    const [row] = await tx
      .insert(destructionEvent)
      .values({
        destructionReference: reference,
        projectId: input.projectId,
        destructionFacilityId: input.destructionFacilityId,
        shipmentId: input.shipmentId ?? null,
        labAnalysisId: input.labAnalysisId ?? null,
        destructionDate: input.destructionDate,
        batchReference: input.batchReference ?? null,
        feedQuantity: formatDecimal(feed),
        eligibleQuantity: formatDecimal(eligible),
        /* Nothing is destroyed until the facility says how much was — and that comes
           from the certificate, not from an assumption about the DRE. */
        destroyedQuantity: "0",
        residualQuantity: "0",
        destructionEfficiency: facility.dre,
        status: "draft",
        createdBy: access.user.id,
      })
      .returning();

    /* Stamp the feed event with the destruction reference. Without this the only way
       to find the lines a batch consumed is to match on the timestamp, which two
       batches destroyed the same morning would collide on. */
    await tx
      .update(materialEvent)
      .set({ sourceReference: reference })
      .where(eq(materialEvent.id, event.id));

    if (input.shipmentId) {
      await tx
        .update(shipment)
        .set({ status: "closed" })
        .where(eq(shipment.id, input.shipmentId));
    }

    await recordAudit(tx, {
      projectId: input.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "destruction.create",
      entityType: "destruction_event",
      entityId: row.id,
      newValue: {
        reference,
        facility: facility.facilityName,
        feed: formatDecimal(feed),
        eligible: formatDecimal(eligible),
        containers: containers.map((c) => c.code),
        materialEvent: event.eventReference,
      },
    });

    return row;
  });
}

export type RecordDestroyedInput = {
  destroyedQuantity: string | number;
  certificateReference: string;
  /** Anything the process left behind, for the facility's own mass balance. */
  residualQuantity?: string | number | null;
};

/**
 * Records what the certificate says was actually destroyed.
 *
 * The quantity is not derived from the DRE: a destruction efficiency describes what
 * the technology achieves, and using it to *compute* the answer would mean the
 * certificate could never disagree with the model. It is the certificate that counts.
 */
export async function recordDestroyed(
  access: ProjectAccess,
  destructionId: string,
  input: RecordDestroyedInput,
) {
  const record = await loadDestruction(destructionId);
  assertCan(access, "destruction.create", record.projectId);

  if (record.status !== "draft" && record.status !== "pending_certificate") {
    throw new DestructionError(
      `A destruction event in state "${record.status}" cannot be edited`,
      "invalid_transition",
    );
  }
  if (!input.certificateReference?.trim()) {
    throw new DestructionError(
      "A certificate reference is required",
      "certificate_reference_required",
    );
  }

  const destroyed = parseDecimal(input.destroyedQuantity);
  const residual = parseDecimal(input.residualQuantity ?? 0);
  const eligible = parseDecimal(record.eligibleQuantity);
  const feed = parseDecimal(record.feedQuantity);

  if (destroyed < 0n) {
    throw new DestructionError("Destroyed quantity cannot be negative", "negative_destroyed");
  }

  /* REQ-65. The CHECK constraints would catch this too; failing here means the
     operator gets a sentence rather than a constraint name. */
  if (destroyed > eligible) {
    throw new DestructionError(
      `${formatDecimal(destroyed)} kg cannot be destroyed when only ${formatDecimal(eligible)} kg ` +
        `of the ${formatDecimal(feed)} kg feed was eligible under the accepted analysis.`,
      "destroyed_exceeds_eligible",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(destructionEvent)
      .set({
        destroyedQuantity: formatDecimal(destroyed),
        residualQuantity: formatDecimal(residual),
        certificateReference: input.certificateReference.trim(),
        status: "pending_certificate",
      })
      .where(eq(destructionEvent.id, destructionId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "destruction.record",
      entityType: "destruction_event",
      entityId: destructionId,
      previousValue: {
        status: record.status,
        destroyed: record.destroyedQuantity,
      },
      newValue: {
        status: "pending_certificate",
        destroyed: formatDecimal(destroyed),
        certificate: row.certificateReference,
      },
    });

    return row;
  });
}

/**
 * Approval — the gate every downstream credit depends on.
 *
 * Four things must all hold (workflow map §3): the certificate is attached, an
 * accepted laboratory analysis establishes eligibility, the facility's permit was
 * valid **on the destruction date**, and the quantities respect `destroyed ≤ eligible
 * ≤ feed`.
 */
export async function approveDestruction(
  access: ProjectAccess,
  destructionId: string,
  note?: string,
) {
  const record = await loadDestruction(destructionId);
  assertCan(access, "destruction.approve", record.projectId);

  if (record.status !== "pending_certificate") {
    throw new DestructionError(
      `A destruction event in state "${record.status}" cannot be approved`,
      "invalid_transition",
    );
  }

  await assertCertificateAttached(record.projectId, destructionId, record.certificateReference);
  await assertEligibilityBasis(record.labAnalysisId);

  const facility = await loadFacility(record.destructionFacilityId);
  assertPermitValid(facility, record.destructionDate);

  if (!facility.dre) {
    throw new DestructionError(
      `${facility.facilityName} has no recorded destruction efficiency. It cannot be approved until the validation report is on file.`,
      "dre_missing",
    );
  }

  const destroyed = parseDecimal(record.destroyedQuantity);
  if (destroyed <= 0n) {
    throw new DestructionError(
      "Nothing has been recorded as destroyed yet",
      "nothing_destroyed",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(destructionEvent)
      .set({
        status: "approved",
        approvedBy: access.user.id,
        approvedAt: new Date(),
      })
      .where(eq(destructionEvent.id, destructionId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "destruction.approve",
      entityType: "destruction_event",
      entityId: destructionId,
      previousValue: { status: record.status },
      newValue: {
        status: "approved",
        destroyed: record.destroyedQuantity,
        eligible: record.eligibleQuantity,
        feed: record.feedQuantity,
      },
      reason: note ?? null,
    });

    return row;
  });
}

/** REQ-67 — after this the database itself refuses further edits. */
export async function lockDestruction(access: ProjectAccess, destructionId: string) {
  const record = await loadDestruction(destructionId);
  assertCan(access, "destruction.lock", record.projectId);

  if (record.status !== "approved") {
    throw new DestructionError(
      `Only an approved destruction event can be locked; this one is "${record.status}"`,
      "invalid_transition",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(destructionEvent)
      .set({ status: "locked", lockedAt: new Date() })
      .where(eq(destructionEvent.id, destructionId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "destruction.lock",
      entityType: "destruction_event",
      entityId: destructionId,
      previousValue: { status: record.status },
      newValue: { status: "locked" },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

async function loadDestruction(id: string) {
  const [row] = await db
    .select()
    .from(destructionEvent)
    .where(eq(destructionEvent.id, id))
    .limit(1);
  if (!row) throw new DestructionError("Unknown destruction event", "not_found");
  return row;
}

async function loadFacility(id: string) {
  const [row] = await db
    .select()
    .from(destructionFacility)
    .where(eq(destructionFacility.id, id))
    .limit(1);
  if (!row) throw new DestructionError("Unknown destruction facility", "unknown_facility");
  return row;
}

/**
 * REQ-60. Validated against the **destruction date**, not against today — a permit
 * that lapsed last week does not invalidate a batch destroyed last month, and one that
 * was renewed since does not retroactively authorise a batch burned while it was
 * expired.
 */
function assertPermitValid(
  facility: { facilityName: string; permitExpiry: string | null; status: string },
  destructionDate: Date,
) {
  if (facility.status !== "active") {
    throw new DestructionError(
      `${facility.facilityName} is ${facility.status}`,
      "facility_inactive",
    );
  }

  if (!facility.permitExpiry) {
    throw new DestructionError(
      `${facility.facilityName} has no recorded permit expiry`,
      "permit_missing",
    );
  }

  if (new Date(facility.permitExpiry) < destructionDate) {
    throw new DestructionError(
      `${facility.facilityName}'s permit expired on ${facility.permitExpiry}, before this destruction took place`,
      "permit_expired",
    );
  }
}

/**
 * The eligible fraction, as a percentage in fixed point.
 *
 * With no accepted analysis the fraction is zero, not one hundred. An unanalysed batch
 * has no established eligible mass, and defaulting it to "all of it" would mean the
 * absence of evidence produced the most favourable answer.
 */
async function resolveEligibleFraction(
  labAnalysisId: string | null,
  projectId: string,
): Promise<Decimal> {
  if (!labAnalysisId) return 0n;

  const [row] = await db
    .select({
      status: labAnalysis.resultStatus,
      eligible: labAnalysis.eligibleMassPercent,
      projectId: sample.projectId,
    })
    .from(labAnalysis)
    .innerJoin(sample, eq(sample.id, labAnalysis.sampleId))
    .where(eq(labAnalysis.id, labAnalysisId))
    .limit(1);

  if (!row) throw new DestructionError("Unknown laboratory analysis", "unknown_analysis");
  if (row.projectId !== projectId) {
    throw new DestructionError(
      "That analysis belongs to a different project",
      "analysis_wrong_project",
    );
  }
  if (row.status !== "accepted") {
    throw new DestructionError(
      `The linked analysis is "${row.status}". Only an accepted analysis can establish eligibility.`,
      "analysis_not_accepted",
    );
  }

  return parseDecimal(row.eligible ?? "0");
}

async function assertEligibilityBasis(labAnalysisId: string | null) {
  if (!labAnalysisId) {
    throw new DestructionError(
      "An accepted laboratory analysis must be linked before approval — it is what establishes how much of the feed was eligible",
      "analysis_required",
    );
  }

  const [row] = await db
    .select({ status: labAnalysis.resultStatus })
    .from(labAnalysis)
    .where(eq(labAnalysis.id, labAnalysisId))
    .limit(1);

  if (!row || row.status !== "accepted") {
    throw new DestructionError(
      `The linked analysis is "${row?.status ?? "missing"}" — approval requires an accepted result`,
      "analysis_not_accepted",
    );
  }
}

/** REQ-66 — the certificate is required for approval, not for recording. */
async function assertCertificateAttached(
  projectId: string,
  destructionId: string,
  certificateReference: string | null,
) {
  if (!certificateReference?.trim()) {
    throw new DestructionError(
      "A destruction certificate reference is required before approval",
      "certificate_required",
    );
  }

  const [attached] = await db
    .select({ id: evidenceFile.id })
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.projectId, projectId),
        eq(evidenceFile.entityType, "destruction_event"),
        eq(evidenceFile.entityId, destructionId),
        eq(evidenceFile.status, "active"),
      ),
    )
    .limit(1);

  if (!attached) {
    throw new DestructionError(
      "The destruction certificate must be attached as evidence before approval",
      "certificate_file_required",
    );
  }
}

async function assertShipmentReceived(shipmentId: string, projectId: string) {
  const [row] = await db
    .select({
      reference: shipment.shipmentReference,
      status: shipment.status,
      projectId: shipment.projectId,
    })
    .from(shipment)
    .where(eq(shipment.id, shipmentId))
    .limit(1);

  if (!row) throw new DestructionError("Unknown shipment", "unknown_shipment");
  if (row.projectId !== projectId) {
    throw new DestructionError(
      "That shipment belongs to a different project",
      "shipment_wrong_project",
    );
  }
  if (row.status !== "received") {
    throw new DestructionError(
      `Shipment ${row.reference} is "${row.status}" — material cannot be destroyed before it has been received and weighed in`,
      "shipment_not_received",
    );
  }
}

/** Containers a destruction event may draw on: received at the facility, non-empty. */
export async function getDestructionFeedCandidates(projectId: string) {
  const rows = await db
    .select({
      id: container.id,
      code: container.containerCode,
      containerType: container.containerType,
      status: container.status,
      balance: sql<string>`container_balance(${container.id})`,
      shipmentReference: shipment.shipmentReference,
    })
    .from(container)
    .leftJoin(shipmentLine, eq(shipmentLine.containerId, container.id))
    .leftJoin(
      shipment,
      and(eq(shipment.id, shipmentLine.shipmentId), eq(shipment.status, "received")),
    )
    .where(eq(container.projectId, projectId));

  return rows
    .map((row) => ({ ...row, balance: Number(row.balance) }))
    .filter((row) => row.balance > 0);
}
