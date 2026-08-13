import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import {
  collectionPoint,
  container,
  equipment,
  refrigerant,
  technician,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { formatDecimal, parseDecimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess, type SessionUser } from "@/lib/auth/session";
import { roleHasPermission, type Permission } from "@/lib/auth/permissions";
import { AdminError } from "./admin";

/**
 * Master data — collection points, equipment, containers, technicians, refrigerants.
 *
 * These are the nouns every ledger row points at. Two consequences shape the whole
 * file:
 *
 *  - **Nothing is deleted.** A container referenced by a movement posted two years ago
 *    has to stay readable, so retiring one is a status change (REQ-74). The same
 *    applies to a technician whose licence lapsed: their past work is still valid.
 *  - **Identity is immutable where the ledger depends on it.** A container's tare
 *    weight is used to derive net weights at receipt; changing it retrospectively
 *    would alter what those weighings meant.
 */

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

/* -------------------------------------------------------------------------- */
/* Collection points                                                          */
/* -------------------------------------------------------------------------- */

export type CollectionPointInput = {
  name: string;
  siteReference: string;
  organisationId?: string | null;
  address?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  country?: string | null;
  siteType?: string | null;
  contactPerson?: string | null;
};

export async function createCollectionPoint(
  access: ProjectAccess,
  projectId: string,
  input: CollectionPointInput,
) {
  assertCan(access, "project.configure", projectId);

  if (!input.name?.trim()) throw new AdminError("A site name is required", "name_required");
  if (!input.siteReference?.trim()) {
    throw new AdminError("A site reference is required", "reference_required");
  }

  const [clash] = await db
    .select({ id: collectionPoint.id })
    .from(collectionPoint)
    .where(
      and(
        eq(collectionPoint.projectId, projectId),
        eq(collectionPoint.siteReference, input.siteReference.trim()),
      ),
    )
    .limit(1);

  if (clash) {
    throw new AdminError(
      `Site reference "${input.siteReference.trim()}" is already used on this project`,
      "reference_taken",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(collectionPoint)
      .values({
        projectId,
        name: input.name.trim(),
        siteReference: input.siteReference.trim(),
        organisationId: input.organisationId || null,
        address: input.address?.trim() || null,
        latitude: input.latitude || null,
        longitude: input.longitude || null,
        country: input.country?.trim() || null,
        siteType: input.siteType?.trim() || null,
        contactPerson: input.contactPerson?.trim() || null,
        status: "active",
        createdBy: access.user.id,
      })
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "collection_point.create",
      entityType: "collection_point",
      entityId: row.id,
      newValue: { name: row.name, reference: row.siteReference },
    });

    return row;
  });
}

export async function setCollectionPointStatus(
  access: ProjectAccess,
  projectId: string,
  id: string,
  status: "active" | "suspended" | "closed",
) {
  assertCan(access, "project.configure", projectId);

  const [previous] = await db
    .select()
    .from(collectionPoint)
    .where(and(eq(collectionPoint.id, id), eq(collectionPoint.projectId, projectId)))
    .limit(1);

  if (!previous) throw new AdminError("Unknown collection point", "not_found");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(collectionPoint)
      .set({ status })
      .where(eq(collectionPoint.id, id))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "collection_point.status_change",
      entityType: "collection_point",
      entityId: id,
      previousValue: { status: previous.status },
      newValue: { status },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Equipment                                                                  */
/* -------------------------------------------------------------------------- */

export type EquipmentInput = {
  collectionPointId: string;
  equipmentReference: string;
  equipmentType: string;
  manufacturer?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  nameplateRefrigerantId?: string | null;
  nameplateCharge?: string | null;
  operationalStatus?: string | null;
  serviceReason?: string | null;
};

export async function createEquipment(
  access: ProjectAccess,
  projectId: string,
  input: EquipmentInput,
) {
  assertCan(access, "project.configure", projectId);

  if (!input.equipmentReference?.trim()) {
    throw new AdminError("An equipment reference is required", "reference_required");
  }
  if (!input.equipmentType?.trim()) {
    throw new AdminError("An equipment type is required", "type_required");
  }

  const [site] = await db
    .select({ id: collectionPoint.id })
    .from(collectionPoint)
    .where(
      and(
        eq(collectionPoint.id, input.collectionPointId),
        eq(collectionPoint.projectId, projectId),
      ),
    )
    .limit(1);

  if (!site) {
    throw new AdminError("That collection point is not on this project", "site_wrong_project");
  }

  if (input.nameplateCharge && parseDecimal(input.nameplateCharge) <= 0n) {
    throw new AdminError("Nameplate charge must be greater than zero", "charge_not_positive");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(equipment)
      .values({
        projectId,
        collectionPointId: input.collectionPointId,
        equipmentReference: input.equipmentReference.trim(),
        equipmentType: input.equipmentType.trim(),
        manufacturer: input.manufacturer?.trim() || null,
        model: input.model?.trim() || null,
        serialNumber: input.serialNumber?.trim() || null,
        nameplateRefrigerantId: input.nameplateRefrigerantId || null,
        nameplateCharge: input.nameplateCharge
          ? formatDecimal(parseDecimal(input.nameplateCharge))
          : null,
        operationalStatus: input.operationalStatus?.trim() || null,
        serviceReason: input.serviceReason?.trim() || null,
        status: "active",
        createdBy: access.user.id,
      })
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "equipment.create",
      entityType: "equipment",
      entityId: row.id,
      newValue: { reference: row.equipmentReference, type: row.equipmentType },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Containers                                                                 */
/* -------------------------------------------------------------------------- */

export type ContainerInput = {
  containerCode: string;
  containerType:
    | "recovery_cylinder"
    | "transport_cylinder"
    | "storage_cylinder"
    | "drum"
    | "aggregation_tank"
    | "destruction_feed";
  serialNumber?: string | null;
  tareWeight: string;
  maximumCapacity: string;
  ownerOrganisationId?: string | null;
  currentLocationId?: string | null;
  commissioningDate?: string | null;
  notes?: string | null;
};

/**
 * Registers a container.
 *
 * The QR token is generated here and never derived from the container code: a label
 * whose payload can be guessed from a code printed on the cylinder beside it is not an
 * identifier, it is a suggestion (plan §21).
 */
export async function createContainer(
  access: ProjectAccess,
  projectId: string,
  input: ContainerInput,
) {
  assertCan(access, "container.create", projectId);

  const code = input.containerCode?.trim();
  if (!code) throw new AdminError("A container code is required", "code_required");

  const tare = parseDecimal(input.tareWeight);
  const capacity = parseDecimal(input.maximumCapacity);

  if (tare <= 0n) {
    throw new AdminError(
      "Tare weight must be greater than zero — it is subtracted from every gross weighing",
      "tare_not_positive",
    );
  }
  if (capacity <= 0n) {
    throw new AdminError("Maximum capacity must be greater than zero", "capacity_not_positive");
  }

  const [clash] = await db
    .select({ id: container.id })
    .from(container)
    .where(and(eq(container.projectId, projectId), eq(container.containerCode, code)))
    .limit(1);

  if (clash) {
    throw new AdminError(
      `Container code "${code}" is already registered on this project`,
      "code_taken",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(container)
      .values({
        projectId,
        containerCode: code,
        qrToken: randomUUID().replace(/-/g, ""),
        containerType: input.containerType,
        serialNumber: input.serialNumber?.trim() || null,
        tareWeight: formatDecimal(tare),
        maximumCapacity: formatDecimal(capacity),
        ownerOrganisationId: input.ownerOrganisationId || null,
        currentLocationId: input.currentLocationId || null,
        commissioningDate: input.commissioningDate || null,
        notes: input.notes?.trim() || null,
        status: "empty",
        createdBy: access.user.id,
      })
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "container.create",
      entityType: "container",
      entityId: row.id,
      newValue: {
        code: row.containerCode,
        type: row.containerType,
        tare: row.tareWeight,
        capacity: row.maximumCapacity,
      },
    });

    return row;
  });
}

/**
 * Retiring a container.
 *
 * Refused while it still holds material: a closed container with a non-zero balance
 * would sit outside the operational screens while still counting toward the project
 * total, which is exactly the kind of quiet divergence the ledger exists to prevent.
 */
export async function retireContainer(
  access: ProjectAccess,
  projectId: string,
  containerId: string,
  reason: string,
) {
  assertCan(access, "container.create", projectId);

  if (!reason || reason.trim().length < 10) {
    throw new AdminError(
      "Retiring a container requires a reason — it stays on every historical movement",
      "reason_required",
    );
  }

  const [row] = await db
    .select({
      code: container.containerCode,
      status: container.status,
      projectId: container.projectId,
      balance: sql<string>`container_balance(${container.id})`,
    })
    .from(container)
    .where(eq(container.id, containerId))
    .limit(1);

  if (!row) throw new AdminError("Unknown container", "not_found");
  if (row.projectId !== projectId) {
    throw new AdminError("That container belongs to a different project", "wrong_project");
  }
  if (parseDecimal(row.balance) > 0n) {
    throw new AdminError(
      `${row.code} still holds ${row.balance} kg. Empty it before retiring it, or the material would leave the operational screens while still counting toward the project total.`,
      "container_not_empty",
    );
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(container)
      .set({ status: "closed" })
      .where(eq(container.id, containerId))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "container.retire",
      entityType: "container",
      entityId: containerId,
      previousValue: { status: row.status },
      newValue: { status: "closed" },
      reason,
    });

    return updated;
  });
}

/* -------------------------------------------------------------------------- */
/* Technicians                                                                */
/* -------------------------------------------------------------------------- */

export type TechnicianInput = {
  organisationId: string;
  fullName: string;
  technicianReference: string;
  licenceReference?: string | null;
  licenceExpiry?: string | null;
  email?: string | null;
  phone?: string | null;
  userId?: string | null;
};

export async function createTechnician(
  access: ProjectAccess,
  projectId: string,
  input: TechnicianInput,
) {
  assertCan(access, "project.configure", projectId);

  if (!input.fullName?.trim()) throw new AdminError("A name is required", "name_required");
  if (!input.technicianReference?.trim()) {
    throw new AdminError("A technician reference is required", "reference_required");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(technician)
      .values({
        organisationId: input.organisationId,
        fullName: input.fullName.trim(),
        technicianReference: input.technicianReference.trim(),
        licenceReference: input.licenceReference?.trim() || null,
        licenceExpiry: input.licenceExpiry || null,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        userId: input.userId || null,
        status: "active",
      })
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "technician.create",
      entityType: "technician",
      entityId: row.id,
      newValue: {
        name: row.fullName,
        reference: row.technicianReference,
        licenceExpiry: row.licenceExpiry,
      },
    });

    return row;
  });
}

export async function setTechnicianStatus(
  access: ProjectAccess,
  projectId: string,
  technicianId: string,
  status: "active" | "suspended" | "closed",
  reason?: string,
) {
  assertCan(access, "project.configure", projectId);

  const [previous] = await db
    .select()
    .from(technician)
    .where(eq(technician.id, technicianId))
    .limit(1);

  if (!previous) throw new AdminError("Unknown technician", "not_found");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(technician)
      .set({ status })
      .where(eq(technician.id, technicianId))
      .returning();

    /* Suspension is forward-looking only. The recovery service checks eligibility
       against the date of the work, so past recoveries by this person stay valid —
       which is correct, and worth stating where someone might expect otherwise. */
    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "technician.status_change",
      entityType: "technician",
      entityId: technicianId,
      previousValue: { status: previous.status },
      newValue: { status },
      reason:
        reason ??
        "Applies to future recoveries only; work already recorded keeps the eligibility that applied on its date.",
    });

    return row;
  });
}

export async function updateTechnicianLicence(
  access: ProjectAccess,
  projectId: string,
  technicianId: string,
  input: { licenceReference?: string | null; licenceExpiry?: string | null },
) {
  assertCan(access, "project.configure", projectId);

  const [previous] = await db
    .select()
    .from(technician)
    .where(eq(technician.id, technicianId))
    .limit(1);

  if (!previous) throw new AdminError("Unknown technician", "not_found");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(technician)
      .set({
        licenceReference:
          input.licenceReference === undefined
            ? previous.licenceReference
            : input.licenceReference,
        licenceExpiry:
          input.licenceExpiry === undefined ? previous.licenceExpiry : input.licenceExpiry,
      })
      .where(eq(technician.id, technicianId))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "technician.licence_update",
      entityType: "technician",
      entityId: technicianId,
      previousValue: { expiry: previous.licenceExpiry, licence: previous.licenceReference },
      newValue: { expiry: row.licenceExpiry, licence: row.licenceReference },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Refrigerants                                                               */
/* -------------------------------------------------------------------------- */

export type RefrigerantInput = {
  refrigerantCode: string;
  refrigerantName: string;
  category: "hfc" | "hcfc" | "cfc" | "blend";
  gwp: string;
  eligible: boolean;
  methodologyVersion: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
};

/**
 * Adds a refrigerant to the master list.
 *
 * GWP is stored per methodology version rather than as a constant, because assessment
 * report revisions change these figures and a destruction event must keep the number
 * that applied when its eligibility was assessed (REQ-54). A "correction" to a GWP is
 * therefore a **new row under a new methodology version**, never an edit — which is
 * why there is no updateRefrigerant here.
 */
export async function createRefrigerant(user: SessionUser, input: RefrigerantInput) {
  if (user.status !== "active") {
    throw new AuthorizationError("Your account is not active");
  }

  const code = input.refrigerantCode?.trim().toUpperCase();
  if (!code) throw new AdminError("A refrigerant code is required", "code_required");
  if (!input.methodologyVersion?.trim()) {
    throw new AdminError(
      "A methodology version is required — GWP figures are only meaningful against one",
      "version_required",
    );
  }

  const gwp = Number(input.gwp);
  if (!Number.isFinite(gwp) || gwp < 0) {
    throw new AdminError("GWP must be a non-negative number", "gwp_invalid");
  }

  const [clash] = await db
    .select({ id: refrigerant.id })
    .from(refrigerant)
    .where(
      and(
        eq(refrigerant.refrigerantCode, code),
        eq(refrigerant.methodologyVersion, input.methodologyVersion.trim()),
      ),
    )
    .limit(1);

  if (clash) {
    throw new AdminError(
      `${code} already exists for methodology version ${input.methodologyVersion.trim()}`,
      "already_exists",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(refrigerant)
      .values({
        refrigerantCode: code,
        refrigerantName: input.refrigerantName.trim(),
        category: input.category,
        gwp: String(gwp),
        eligible: input.eligible,
        methodologyVersion: input.methodologyVersion.trim(),
        effectiveFrom: input.effectiveFrom || null,
        effectiveTo: input.effectiveTo || null,
      })
      .returning();

    await recordAudit(tx, {
      projectId: null,
      actor: { id: user.id, label: user.name },
      action: "refrigerant.create",
      entityType: "refrigerant",
      entityId: row.id,
      newValue: {
        code: row.refrigerantCode,
        gwp: row.gwp,
        eligible: row.eligible,
        methodologyVersion: row.methodologyVersion,
      },
    });

    return row;
  });
}
