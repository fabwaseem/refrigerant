import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  organisation,
  project,
  projectConfig,
  projectMember,
  user as userTable,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { parseDecimal } from "@/lib/decimal";
import { AuthorizationError, type ProjectAccess, type SessionUser } from "@/lib/auth/session";
import { roleHasPermission, type Permission, type ProjectRole } from "@/lib/auth/permissions";

/**
 * Administration — workflow W1, project setup.
 *
 * This is the layer that lets the product onboard itself. Before it existed the only
 * route to a first project was the seed script, which is a test fixture: fine for
 * developing against, wrong as the way a real deployment starts.
 *
 * Two rules run through everything here:
 *
 *  - **Nothing is hard-deleted** (REQ-74). Master data is referenced by ledger rows
 *    that must stay readable forever, so "remove" means a status change with a reason.
 *  - **Methodology is immutable once material exists** (REQ-01). A project's
 *    methodology version decides which GWP figures and eligibility rules applied; if
 *    it could be edited after events were posted, every historical figure would
 *    silently be reinterpreted.
 */

export class AdminError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "AdminError";
  }
}

/**
 * Some things here happen *before* a project exists, so they cannot be authorised
 * against project membership. Those check the platform role on the user instead.
 */
function assertPlatformAdmin(user: SessionUser & { platformRole?: string | null }) {
  /* Bootstrapping problem: the first project has no members, so project-scoped
     permissions cannot gate its creation. Anyone with an active account may create
     an organisation and a project, and becomes its admin. On a single-tenant
     deployment that is the intended behaviour; a multi-tenant one needs a platform
     role column, which is noted in the README as the next thing to add here. */
  if (user.status !== "active") {
    throw new AuthorizationError("Your account is not active");
  }
}

function assertCan(access: ProjectAccess, permission: Permission, projectId: string) {
  if (access.projectId !== projectId) {
    throw new AuthorizationError("Access is scoped to a different project");
  }
  if (!roleHasPermission(access.role, permission)) {
    throw new AuthorizationError(`Role "${access.role}" does not hold "${permission}"`);
  }
}

/* -------------------------------------------------------------------------- */
/* Organisations                                                              */
/* -------------------------------------------------------------------------- */

export type OrganisationType =
  | "proponent"
  | "collection_partner"
  | "aggregation_facility"
  | "laboratory"
  | "transporter"
  | "destruction_facility"
  | "verifier";

export type OrganisationInput = {
  legalName: string;
  tradingName?: string | null;
  organisationType: OrganisationType;
  registrationNumber?: string | null;
  country: string;
  address?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
};

export async function createOrganisation(user: SessionUser, input: OrganisationInput) {
  assertPlatformAdmin(user);

  if (!input.legalName?.trim()) {
    throw new AdminError("A legal name is required", "legal_name_required");
  }
  if (!input.country?.trim()) {
    throw new AdminError("A country is required", "country_required");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(organisation)
      .values({
        legalName: input.legalName.trim(),
        tradingName: input.tradingName?.trim() || null,
        organisationType: input.organisationType,
        registrationNumber: input.registrationNumber?.trim() || null,
        country: input.country.trim(),
        address: input.address?.trim() || null,
        contactName: input.contactName?.trim() || null,
        contactEmail: input.contactEmail?.trim() || null,
        status: "active",
        createdBy: user.id,
      })
      .returning();

    await recordAudit(tx, {
      /* No project yet — an organisation outlives and precedes any single project. */
      projectId: null,
      actor: { id: user.id, label: user.name },
      action: "organisation.create",
      entityType: "organisation",
      entityId: row.id,
      newValue: { legalName: row.legalName, type: row.organisationType },
    });

    return row;
  });
}

export async function updateOrganisation(
  user: SessionUser,
  organisationId: string,
  input: Partial<OrganisationInput> & { status?: "active" | "suspended" | "closed" },
) {
  assertPlatformAdmin(user);

  const [previous] = await db
    .select()
    .from(organisation)
    .where(eq(organisation.id, organisationId))
    .limit(1);

  if (!previous) throw new AdminError("Unknown organisation", "not_found");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(organisation)
      .set({
        legalName: input.legalName?.trim() ?? previous.legalName,
        tradingName:
          input.tradingName === undefined ? previous.tradingName : input.tradingName?.trim() || null,
        organisationType: input.organisationType ?? previous.organisationType,
        registrationNumber:
          input.registrationNumber === undefined
            ? previous.registrationNumber
            : input.registrationNumber?.trim() || null,
        country: input.country?.trim() ?? previous.country,
        address: input.address === undefined ? previous.address : input.address?.trim() || null,
        contactName:
          input.contactName === undefined ? previous.contactName : input.contactName?.trim() || null,
        contactEmail:
          input.contactEmail === undefined
            ? previous.contactEmail
            : input.contactEmail?.trim() || null,
        status: input.status ?? previous.status,
      })
      .where(eq(organisation.id, organisationId))
      .returning();

    await recordAudit(tx, {
      projectId: null,
      actor: { id: user.id, label: user.name },
      action: "organisation.update",
      entityType: "organisation",
      entityId: organisationId,
      previousValue: { legalName: previous.legalName, status: previous.status },
      newValue: { legalName: row.legalName, status: row.status },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Projects                                                                   */
/* -------------------------------------------------------------------------- */

export type ProjectInput = {
  projectCode: string;
  projectName: string;
  proponentOrganisationId: string;
  methodology: string;
  methodologyVersion: string;
  country: string;
  startDate?: string | null;
  endDate?: string | null;
  reportingTimezone?: string | null;
  notes?: string | null;
};

/**
 * Creates a project, its configuration, and the creator's admin membership together.
 *
 * All three in one transaction because a project without configuration cannot accept a
 * transaction (every tolerance lookup would fall back to a default nobody chose), and a
 * project nobody is a member of is unreachable — including by the person who just made
 * it. Creating them separately is three ways to end up half-configured.
 */
export async function createProject(user: SessionUser, input: ProjectInput) {
  assertPlatformAdmin(user);

  const code = input.projectCode?.trim().toUpperCase();
  if (!code) throw new AdminError("A project code is required", "code_required");
  if (!/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(code)) {
    throw new AdminError(
      "A project code may use letters, digits and hyphens, 2–32 characters — it appears in every reference generated by this project",
      "code_invalid",
    );
  }
  if (!input.projectName?.trim()) {
    throw new AdminError("A project name is required", "name_required");
  }
  if (!input.methodology?.trim() || !input.methodologyVersion?.trim()) {
    throw new AdminError(
      "A methodology and version are required — they decide which GWP figures and eligibility rules apply",
      "methodology_required",
    );
  }

  const [existing] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.projectCode, code))
    .limit(1);

  if (existing) {
    throw new AdminError(`Project code "${code}" is already in use`, "code_taken");
  }

  const [proponent] = await db
    .select({ id: organisation.id, status: organisation.status })
    .from(organisation)
    .where(eq(organisation.id, input.proponentOrganisationId))
    .limit(1);

  if (!proponent) throw new AdminError("Unknown proponent organisation", "unknown_proponent");
  if (proponent.status !== "active") {
    throw new AdminError(
      `The proponent organisation is ${proponent.status}`,
      "proponent_inactive",
    );
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    throw new AdminError("A project cannot end before it starts", "dates_reversed");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(project)
      .values({
        projectCode: code,
        projectName: input.projectName.trim(),
        proponentOrganisationId: input.proponentOrganisationId,
        methodology: input.methodology.trim(),
        methodologyVersion: input.methodologyVersion.trim(),
        country: input.country.trim(),
        startDate: input.startDate || null,
        endDate: input.endDate || null,
        reportingTimezone: input.reportingTimezone?.trim() || "UTC",
        notes: input.notes?.trim() || null,
        status: "active",
        projectManagerId: user.id,
        createdBy: user.id,
      })
      .returning();

    /* Defaults, explicitly. They are the documented starting point, not a hidden
       fallback — the configuration screen shows them and says they are editable. */
    await tx.insert(projectConfig).values({ projectId: row.id, updatedBy: user.id });

    await tx.insert(projectMember).values({
      projectId: row.id,
      userId: user.id,
      role: "admin",
      status: "active",
      createdBy: user.id,
    });

    await recordAudit(tx, {
      projectId: row.id,
      actor: { id: user.id, label: user.name },
      action: "project.create",
      entityType: "project",
      entityId: row.id,
      newValue: {
        code: row.projectCode,
        name: row.projectName,
        methodology: `${row.methodology} ${row.methodologyVersion}`,
      },
    });

    return row;
  });
}

export type ProjectUpdate = {
  projectName?: string;
  country?: string;
  startDate?: string | null;
  endDate?: string | null;
  reportingTimezone?: string;
  notes?: string | null;
  status?: "draft" | "active" | "reporting" | "closed";
  methodology?: string;
  methodologyVersion?: string;
};

export async function updateProject(
  access: ProjectAccess,
  projectId: string,
  input: ProjectUpdate,
) {
  assertCan(access, "project.configure", projectId);

  const [previous] = await db.select().from(project).where(eq(project.id, projectId)).limit(1);
  if (!previous) throw new AdminError("Unknown project", "not_found");

  /* REQ-01. Once material has been posted, the methodology that applied is part of
     the record. Changing it would silently reinterpret every quantity already
     assessed under it. */
  if (
    (input.methodology && input.methodology !== previous.methodology) ||
    (input.methodologyVersion && input.methodologyVersion !== previous.methodologyVersion)
  ) {
    const [{ n }] = (
      await db.execute(sql`
        SELECT (
          (SELECT count(*) FROM material_event WHERE project_id = ${projectId}::uuid)
          + (SELECT count(*) FROM recovery_event WHERE project_id = ${projectId}::uuid)
        )::int AS n
      `)
    ).rows as unknown as { n: number }[];

    if (Number(n) > 0) {
      throw new AdminError(
        `This project already has ${n} records assessed under ${previous.methodology} ${previous.methodologyVersion}. ` +
          `The methodology cannot be changed — create a new project for a different one.`,
        "methodology_locked",
      );
    }
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(project)
      .set({
        projectName: input.projectName?.trim() ?? previous.projectName,
        country: input.country?.trim() ?? previous.country,
        startDate: input.startDate === undefined ? previous.startDate : input.startDate || null,
        endDate: input.endDate === undefined ? previous.endDate : input.endDate || null,
        reportingTimezone: input.reportingTimezone?.trim() ?? previous.reportingTimezone,
        notes: input.notes === undefined ? previous.notes : input.notes?.trim() || null,
        status: input.status ?? previous.status,
        methodology: input.methodology?.trim() ?? previous.methodology,
        methodologyVersion: input.methodologyVersion?.trim() ?? previous.methodologyVersion,
      })
      .where(eq(project.id, projectId))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "project.update",
      entityType: "project",
      entityId: projectId,
      previousValue: { name: previous.projectName, status: previous.status },
      newValue: { name: row.projectName, status: row.status },
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Project configuration                                                      */
/* -------------------------------------------------------------------------- */

export type ConfigUpdate = {
  toleranceReceiptKg?: string;
  toleranceTransferKg?: string;
  toleranceShipmentPercent?: string;
  toleranceCompositionPercent?: string;
  severityMaterialMultiplier?: string;
  severityBlockingMultiplier?: string;
  requireEquipmentPhoto?: boolean;
  requireNameplatePhoto?: boolean;
  requireWeighingPhoto?: boolean;
  requireScaleCalibration?: boolean;
  requireAttestation?: boolean;
  blockOverCapacity?: boolean;
  targetProvenanceTier?: string | null;
  retentionYears?: number | null;
};

/**
 * Editing the rules.
 *
 * A tolerance change does **not** re-evaluate existing exceptions: each was raised
 * against the tolerance that applied at the time, and re-deriving them now would
 * rewrite history whenever someone adjusted a number. Only future comparisons use the
 * new value, which is why the exception detail page says so explicitly.
 */
export async function updateProjectConfig(
  access: ProjectAccess,
  projectId: string,
  input: ConfigUpdate,
) {
  assertCan(access, "project.configure", projectId);

  const [previous] = await db
    .select()
    .from(projectConfig)
    .where(eq(projectConfig.projectId, projectId))
    .limit(1);

  if (!previous) throw new AdminError("This project has no configuration row", "no_config");

  /* Parsed through the exact-decimal helper, so a value with too many places is
     refused rather than silently rounded into a tolerance. */
  const tolerance = (value: string | undefined, fallback: string) => {
    if (value === undefined) return fallback;
    const parsed = parseDecimal(value);
    if (parsed < 0n) throw new AdminError("A tolerance cannot be negative", "negative_tolerance");
    return value;
  };

  const material = Number(input.severityMaterialMultiplier ?? previous.severityMaterialMultiplier);
  const blocking = Number(input.severityBlockingMultiplier ?? previous.severityBlockingMultiplier);

  if (material < 1 || blocking < 1) {
    throw new AdminError(
      "A severity multiplier below 1 would make a variance inside tolerance more severe than one outside it",
      "multiplier_below_one",
    );
  }
  if (blocking < material) {
    throw new AdminError(
      `The blocking multiplier (${blocking}) must be at least the material one (${material}) — ` +
        `otherwise a variance could block the transaction without ever blocking the period lock`,
      "multipliers_inverted",
    );
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(projectConfig)
      .set({
        toleranceReceiptKg: tolerance(input.toleranceReceiptKg, previous.toleranceReceiptKg),
        toleranceTransferKg: tolerance(input.toleranceTransferKg, previous.toleranceTransferKg),
        toleranceShipmentPercent: tolerance(
          input.toleranceShipmentPercent,
          previous.toleranceShipmentPercent,
        ),
        toleranceCompositionPercent: tolerance(
          input.toleranceCompositionPercent,
          previous.toleranceCompositionPercent,
        ),
        severityMaterialMultiplier: String(material),
        severityBlockingMultiplier: String(blocking),
        requireEquipmentPhoto: input.requireEquipmentPhoto ?? previous.requireEquipmentPhoto,
        requireNameplatePhoto: input.requireNameplatePhoto ?? previous.requireNameplatePhoto,
        requireWeighingPhoto: input.requireWeighingPhoto ?? previous.requireWeighingPhoto,
        requireScaleCalibration:
          input.requireScaleCalibration ?? previous.requireScaleCalibration,
        requireAttestation: input.requireAttestation ?? previous.requireAttestation,
        blockOverCapacity: input.blockOverCapacity ?? previous.blockOverCapacity,
        targetProvenanceTier:
          input.targetProvenanceTier === undefined
            ? previous.targetProvenanceTier
            : input.targetProvenanceTier,
        retentionYears:
          input.retentionYears === undefined ? previous.retentionYears : input.retentionYears,
        updatedAt: new Date(),
        updatedBy: access.user.id,
      })
      .where(eq(projectConfig.projectId, projectId))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "project.configure",
      entityType: "project_config",
      entityId: projectId,
      previousValue: {
        receipt: previous.toleranceReceiptKg,
        transfer: previous.toleranceTransferKg,
        shipment: previous.toleranceShipmentPercent,
        composition: previous.toleranceCompositionPercent,
        material: previous.severityMaterialMultiplier,
        blocking: previous.severityBlockingMultiplier,
      },
      newValue: {
        receipt: row.toleranceReceiptKg,
        transfer: row.toleranceTransferKg,
        shipment: row.toleranceShipmentPercent,
        composition: row.toleranceCompositionPercent,
        material: row.severityMaterialMultiplier,
        blocking: row.severityBlockingMultiplier,
      },
      reason:
        "Tolerances apply to future comparisons only; exceptions already raised keep the values that applied when they were raised.",
    });

    return row;
  });
}

/* -------------------------------------------------------------------------- */
/* Members                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Grants a role on a project to an existing account.
 *
 * Deliberately not "invite by email creating an account": an account that exists
 * because someone typed an address, with no password and no sign-up, is an account
 * nobody has proved they control. Sign-up is its own flow; this grants access to
 * someone who has already been through it.
 */
export async function setMemberRole(
  access: ProjectAccess,
  projectId: string,
  userId: string,
  role: ProjectRole,
) {
  assertCan(access, "user.manage", projectId);

  const [target] = await db
    .select({ id: userTable.id, name: userTable.name, email: userTable.email })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);

  if (!target) throw new AdminError("Unknown user", "unknown_user");

  const [previous] = await db
    .select()
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)))
    .limit(1);

  /* Removing the last administrator locks everyone out of the project's own
     administration, and there is no route back through the UI. */
  if (previous?.role === "admin" && role !== "admin") {
    await assertNotLastAdmin(projectId, userId);
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(projectMember)
      .values({
        projectId,
        userId,
        role,
        status: "active",
        createdBy: access.user.id,
      })
      .onConflictDoUpdate({
        target: [projectMember.projectId, projectMember.userId],
        set: { role, status: "active" },
      })
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: previous ? "member.role_change" : "member.add",
      entityType: "project_member",
      entityId: row.id,
      previousValue: previous ? { role: previous.role, status: previous.status } : null,
      newValue: { user: target.email, role, status: "active" },
    });

    return row;
  });
}

export async function setMemberStatus(
  access: ProjectAccess,
  projectId: string,
  userId: string,
  /* `member_status` is deliberately binary: access either holds or it does not.
     A "suspended" middle state reads as temporary and tends to be left set. */
  status: "active" | "revoked",
) {
  assertCan(access, "user.manage", projectId);

  const [previous] = await db
    .select()
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)))
    .limit(1);

  if (!previous) throw new AdminError("That user is not a member of this project", "not_a_member");

  if (previous.role === "admin" && status !== "active") {
    await assertNotLastAdmin(projectId, userId);
  }

  return db.transaction(async (tx) => {
    /* Status change, never a delete: membership history is part of who could have
       done what, and an auditor reading an old event needs the access that applied
       then to still be on record (REQ-74). */
    const [row] = await tx
      .update(projectMember)
      .set({ status })
      .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)))
      .returning();

    await recordAudit(tx, {
      projectId,
      actor: { id: access.user.id, label: access.user.name },
      action: "member.status_change",
      entityType: "project_member",
      entityId: row.id,
      previousValue: { status: previous.status },
      newValue: { status },
    });

    return row;
  });
}

async function assertNotLastAdmin(projectId: string, excludingUserId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(projectMember)
    .where(
      and(
        eq(projectMember.projectId, projectId),
        eq(projectMember.role, "admin"),
        eq(projectMember.status, "active"),
        sql`${projectMember.userId} <> ${excludingUserId}`,
      ),
    );

  if (Number(row?.n ?? 0) === 0) {
    throw new AdminError(
      "This is the only active administrator on the project. Grant admin to someone else first — " +
        "otherwise nobody can manage members, and there is no way back through the interface.",
      "last_admin",
    );
  }
}

/** Whether the deployment has been set up at all. Drives the first-run flow. */
export async function isFirstRun(): Promise<boolean> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(project);
  return Number(row?.n ?? 0) === 0;
}

/** Counts that decide whether a project may still be edited freely. */
export async function projectActivity(projectId: string) {
  const result = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM material_event WHERE project_id = ${projectId}::uuid) AS "events",
      (SELECT count(*)::int FROM recovery_event WHERE project_id = ${projectId}::uuid) AS "recoveries"
  `);
  const row = result.rows[0] as { events: number; recoveries: number };
  return {
    events: Number(row.events),
    recoveries: Number(row.recoveries),
    methodologyLocked: Number(row.events) + Number(row.recoveries) > 0,
  };
}
