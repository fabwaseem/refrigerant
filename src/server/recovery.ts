import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  attestation,
  container,
  equipment,
  evidenceFile,
  projectConfig,
  recoveryEvent,
  technician,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { formatDecimal, parseDecimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { LedgerError, postMaterialEvent } from "./ledger";

/**
 * Recovery workflow — MVP_WORKFLOW_AND_SCREEN_MAP §3.
 *
 *   draft → submitted → under_review → accepted
 *                             ├→ rejected → (correct) → draft
 *                             └→ voided
 *
 * A recovery is a **claim**. It becomes mass in the ledger only on acceptance, which
 * is the single place `postMaterialEvent` is called with a `recovery_input` line. That
 * boundary is why a technician can hold `recovery.create` without being able to change
 * project inventory.
 */

/**
 * Services take an already-verified `ProjectAccess` rather than reaching for the
 * request themselves. Two reasons: the transport layer is the right place to resolve
 * a session, and a service that depends on `next/headers` cannot be tested outside a
 * request. The permission is re-asserted here anyway — defence in depth costs one
 * array scan.
 */
function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

export class RecoveryError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "RecoveryError";
  }
}

export type CreateRecoveryInput = {
  projectId: string;
  equipmentId: string;
  collectionPointId: string;
  technicianId: string;
  refrigerantId?: string | null;
  quantityRecovered: string | number;
  destinationContainerId: string;
  activity: "service" | "decommissioning";
  serviceReason?: string | null;
  reuseConfirmation: boolean;
  existingIncentiveConfirmation?: boolean | null;
  recoveryStartedAt?: Date | null;
  recoveryCompletedAt: Date;
  latitude?: string | number | null;
  longitude?: string | number | null;
  provenanceTier?: string | null;
};

/* -------------------------------------------------------------------------- */

export async function createRecovery(access: ProjectAccess, input: CreateRecoveryInput) {
  assertCan(access, "recovery.create", input.projectId);

  const quantity = parseDecimal(input.quantityRecovered);
  if (quantity <= 0n) {
    throw new RecoveryError("Recovered quantity must be greater than zero", "quantity_zero");
  }

  await assertTechnicianEligible(input.technicianId, input.recoveryCompletedAt);
  await assertContainerUsable(input.destinationContainerId, input.projectId);
  await assertEquipmentInProject(input.equipmentId, input.projectId);

  return db.transaction(async (tx) => {
    const [{ reference }] = (
      await tx.execute(
        sql`SELECT next_reference(${input.projectId}::uuid, 'R') AS reference`,
      )
    ).rows as unknown as { reference: string }[];

    const [row] = await tx
      .insert(recoveryEvent)
      .values({
        recoveryReference: reference,
        projectId: input.projectId,
        equipmentId: input.equipmentId,
        collectionPointId: input.collectionPointId,
        technicianId: input.technicianId,
        refrigerantId: input.refrigerantId ?? null,
        quantityRecovered: formatDecimal(quantity),
        destinationContainerId: input.destinationContainerId,
        activity: input.activity,
        serviceReason: input.serviceReason ?? null,
        reuseConfirmation: input.reuseConfirmation,
        existingIncentiveConfirmation: input.existingIncentiveConfirmation ?? null,
        recoveryStartedAt: input.recoveryStartedAt ?? null,
        recoveryCompletedAt: input.recoveryCompletedAt,
        latitude: input.latitude != null ? String(input.latitude) : null,
        longitude: input.longitude != null ? String(input.longitude) : null,
        provenanceTier: input.provenanceTier ?? null,
        status: "draft",
        createdBy: access.user.id,
      })
      .returning();

    await recordAudit(tx, {
      projectId: input.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "recovery.create",
      entityType: "recovery_event",
      entityId: row.id,
      newValue: { reference, quantity: formatDecimal(quantity), status: "draft" },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */

export async function submitRecovery(access: ProjectAccess, recoveryId: string) {
  const record = await loadRecovery(recoveryId);
  assertCan(access, "recovery.submit", record.projectId);

  if (record.status !== "draft" && record.status !== "rejected") {
    throw new RecoveryError(
      `A recovery in state "${record.status}" cannot be submitted`,
      "invalid_transition",
    );
  }

  await assertTechnicianEligible(record.technicianId, record.recoveryCompletedAt);
  await assertEvidenceComplete(record.projectId, record.recoveryReference, record.id);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(recoveryEvent)
      .set({
        status: "submitted",
        submittedAt: new Date(),
        submittedBy: access.user.id,
      })
      .where(eq(recoveryEvent.id, recoveryId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "recovery.submit",
      entityType: "recovery_event",
      entityId: recoveryId,
      previousValue: { status: record.status },
      newValue: { status: "submitted" },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */

/**
 * Acceptance is the moment a claim becomes inventory.
 *
 * The ledger write and the status change commit together — a recovery that reads
 * "accepted" while its mass never entered a container, or vice versa, is precisely the
 * inconsistency an auditor would find.
 */
export async function acceptRecovery(
  access: ProjectAccess,
  recoveryId: string,
  note?: string,
) {
  const record = await loadRecovery(recoveryId);
  assertCan(access, "recovery.review", record.projectId);

  if (record.status !== "submitted" && record.status !== "under_review") {
    throw new RecoveryError(
      `A recovery in state "${record.status}" cannot be accepted`,
      "invalid_transition",
    );
  }
  if (record.materialEventId) {
    throw new RecoveryError("This recovery has already been posted", "already_posted");
  }

  await assertTechnicianEligible(record.technicianId, record.recoveryCompletedAt);
  await assertEvidenceComplete(record.projectId, record.recoveryReference, record.id);

  const event = await postMaterialEvent({
    access,
    eventType: "recovery_input",
    occurredAt: record.recoveryCompletedAt,
    locationId: record.collectionPointId,
    sourceReference: record.recoveryReference,
    notes: note ?? null,
    lines: [
      {
        // No source: this is mass entering the system from source equipment.
        sourceContainerId: null,
        destinationContainerId: record.destinationContainerId,
        quantity: record.quantityRecovered,
        refrigerantId: record.refrigerantId,
        recoveryEventId: record.id,
      },
    ],
  });

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(recoveryEvent)
      .set({
        status: "accepted",
        reviewedAt: new Date(),
        reviewedBy: access.user.id,
        materialEventId: event.id,
      })
      .where(eq(recoveryEvent.id, recoveryId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "recovery.accept",
      entityType: "recovery_event",
      entityId: recoveryId,
      previousValue: { status: record.status },
      newValue: { status: "accepted", materialEvent: event.eventReference },
      reason: note ?? null,
    });

    return row;
  });
}

export async function rejectRecovery(
  access: ProjectAccess,
  recoveryId: string,
  reason: string,
) {
  if (!reason || reason.trim().length < 10) {
    throw new RecoveryError(
      "Rejecting a recovery requires a substantive reason — the technician has to act on it",
      "reason_required",
    );
  }

  const record = await loadRecovery(recoveryId);
  assertCan(access, "recovery.review", record.projectId);

  if (record.status !== "submitted" && record.status !== "under_review") {
    throw new RecoveryError(
      `A recovery in state "${record.status}" cannot be rejected`,
      "invalid_transition",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(recoveryEvent)
      .set({ status: "rejected", reviewedAt: new Date(), reviewedBy: access.user.id })
      .where(eq(recoveryEvent.id, recoveryId))
      .returning();

    await recordAudit(tx, {
      projectId: record.projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "recovery.reject",
      entityType: "recovery_event",
      entityId: recoveryId,
      previousValue: { status: record.status },
      newValue: { status: "rejected" },
      reason,
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

async function loadRecovery(id: string) {
  const [row] = await db.select().from(recoveryEvent).where(eq(recoveryEvent.id, id)).limit(1);
  if (!row) throw new RecoveryError("Unknown recovery", "not_found");
  return row;
}

/**
 * REQ-12/REQ-13. The licence is checked against the **recovery date**, not today —
 * a certificate that expired last week does not invalidate work done last month.
 */
async function assertTechnicianEligible(technicianId: string, at: Date) {
  const [tech] = await db
    .select({
      name: technician.fullName,
      status: technician.status,
      expiry: technician.licenceExpiry,
    })
    .from(technician)
    .where(eq(technician.id, technicianId))
    .limit(1);

  if (!tech) throw new RecoveryError("Unknown technician", "unknown_technician");

  if (tech.status !== "active") {
    throw new RecoveryError(
      `${tech.name} is ${tech.status} and cannot submit recoveries`,
      "technician_not_active",
    );
  }

  if (tech.expiry && new Date(tech.expiry) < at) {
    throw new RecoveryError(
      `${tech.name}'s certification expired on ${tech.expiry}, before this recovery took place`,
      "licence_expired",
    );
  }
}

async function assertContainerUsable(containerId: string, projectId: string) {
  const [row] = await db
    .select({
      code: container.containerCode,
      status: container.status,
      projectId: container.projectId,
    })
    .from(container)
    .where(eq(container.id, containerId))
    .limit(1);

  if (!row) throw new RecoveryError("Unknown container", "unknown_container");

  /* Cross-project use would silently move mass between ledgers. */
  if (row.projectId !== projectId) {
    throw new RecoveryError(
      `Container ${row.code} belongs to a different project`,
      "container_wrong_project",
    );
  }
  if (row.status === "closed" || row.status === "damaged") {
    throw new RecoveryError(
      `Container ${row.code} is ${row.status} and cannot receive refrigerant`,
      "container_unavailable",
    );
  }
}

async function assertEquipmentInProject(equipmentId: string, projectId: string) {
  const [row] = await db
    .select({ projectId: equipment.projectId })
    .from(equipment)
    .where(eq(equipment.id, equipmentId))
    .limit(1);

  if (!row) throw new RecoveryError("Unknown equipment", "unknown_equipment");
  if (row.projectId !== projectId) {
    throw new RecoveryError("Equipment belongs to a different project", "equipment_wrong_project");
  }
}

/**
 * REQ-20/REQ-22. Which documents are mandatory is project configuration, not a
 * hard-coded rule (plan §3.7) — so this reads `project_config` rather than a constant.
 */
async function assertEvidenceComplete(
  projectId: string,
  recoveryReference: string,
  recoveryId: string,
) {
  const [config] = await db
    .select()
    .from(projectConfig)
    .where(eq(projectConfig.projectId, projectId))
    .limit(1);

  if (!config) return;

  const held = await db
    .select({ documentType: evidenceFile.documentType })
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.entityType, "recovery_event"),
        eq(evidenceFile.entityId, recoveryId),
        eq(evidenceFile.status, "active"),
      ),
    );

  const kinds = new Set(held.map((h) => h.documentType));
  const missing: string[] = [];

  if (config.requireEquipmentPhoto && !kinds.has("equipment_photo")) {
    missing.push("equipment photograph");
  }
  if (config.requireNameplatePhoto && !kinds.has("nameplate_photo")) {
    missing.push("nameplate photograph");
  }

  if (config.requireAttestation) {
    const [signed] = await db
      .select({ id: attestation.id })
      .from(attestation)
      .where(eq(attestation.recoveryEventId, recoveryId))
      .limit(1);
    if (!signed) missing.push("technician attestation");
  }

  if (missing.length > 0) {
    throw new RecoveryError(
      `${recoveryReference} is missing required evidence: ${missing.join(", ")}`,
      "missing_evidence",
    );
  }
}

export { LedgerError };
export type RecoveryAccess = ProjectAccess;
