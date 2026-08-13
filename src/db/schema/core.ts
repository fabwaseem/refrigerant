import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import {
  entityStatus,
  memberStatus,
  organisationType,
  projectRole,
  projectStatus,
  reportingPeriodStatus,
} from "./enums";

/** Quantity columns are exact decimals — floats are banned (DATA_MODEL §1). */
const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });

export const organisation = pgTable("organisation", {
  id: uuid("id").primaryKey().defaultRandom(),
  legalName: text("legal_name").notNull(),
  tradingName: text("trading_name"),
  organisationType: organisationType("organisation_type").notNull(),
  registrationNumber: text("registration_number"),
  country: text("country").notNull(),
  address: text("address"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  status: entityStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: text("created_by").references(() => user.id),
});

export const project = pgTable(
  "project",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectCode: text("project_code").notNull().unique(),
    projectName: text("project_name").notNull(),
    proponentOrganisationId: uuid("proponent_organisation_id")
      .notNull()
      .references(() => organisation.id),
    methodology: text("methodology").notNull(),
    /** REQ-01 — immutable once transactions exist; enforced in the service layer. */
    methodologyVersion: text("methodology_version").notNull(),
    country: text("country").notNull(),
    startDate: date("start_date"),
    endDate: date("end_date"),
    status: projectStatus("status").notNull().default("draft"),
    defaultUnit: text("default_unit").notNull().default("kg"),
    reportingTimezone: text("reporting_timezone").notNull().default("UTC"),
    projectManagerId: text("project_manager_id").references(() => user.id),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    check("project_dates_ordered", sql`${t.endDate} IS NULL OR ${t.endDate} >= ${t.startDate}`),
  ],
);

/**
 * Every configurable rule, isolated from `project` so that changing a tolerance is a
 * single narrow audited write rather than an update to the project record.
 *
 * Plan §3.7: rules must not be hard-coded where they vary by protocol version,
 * country or project.
 */
export const projectConfig = pgTable(
  "project_config",
  {
    projectId: uuid("project_id")
      .primaryKey()
      .references(() => project.id, { onDelete: "cascade" }),

    toleranceReceiptKg: qty("tolerance_receipt_kg").notNull().default("0.500"),
    toleranceTransferKg: qty("tolerance_transfer_kg").notNull().default("0.300"),
    toleranceShipmentPercent: numeric("tolerance_shipment_percent", {
      precision: 6,
      scale: 3,
    })
      .notNull()
      .default("0.250"),
    toleranceCompositionPercent: numeric("tolerance_composition_percent", {
      precision: 6,
      scale: 3,
    })
      .notNull()
      .default("2.000"),

    /** Severity band multipliers — see LINEAGE_AND_MASS_BALANCE_SPEC §4.4. */
    severityMaterialMultiplier: numeric("severity_material_multiplier", {
      precision: 6,
      scale: 2,
    })
      .notNull()
      .default("2.00"),
    severityBlockingMultiplier: numeric("severity_blocking_multiplier", {
      precision: 6,
      scale: 2,
    })
      .notNull()
      .default("5.00"),

    requireEquipmentPhoto: boolean("require_equipment_photo").notNull().default(true),
    requireNameplatePhoto: boolean("require_nameplate_photo").notNull().default(true),
    requireWeighingPhoto: boolean("require_weighing_photo").notNull().default(false),
    requireScaleCalibration: boolean("require_scale_calibration").notNull().default(false),
    requireAttestation: boolean("require_attestation").notNull().default(true),

    /** Block rather than warn when a destination would exceed capacity. */
    blockOverCapacity: boolean("block_over_capacity").notNull().default(true),

    targetProvenanceTier: text("target_provenance_tier"),
    retentionYears: integer("retention_years"),

    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => user.id),
  },
);

export const reportingPeriod = pgTable(
  "reporting_period",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: reportingPeriodStatus("status").notNull().default("open"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedBy: text("locked_by").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("period_dates_ordered", sql`${t.periodEnd} > ${t.periodStart}`),
    index("reporting_period_project_idx").on(t.projectId, t.periodStart),
  ],
);

/**
 * The access grant. Authorisation is per project, so a user may be a technician on one
 * project and a verifier on another.
 */
export const projectMember = pgTable(
  "project_member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: projectRole("role").notNull(),
    status: memberStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("project_member_unique").on(t.projectId, t.userId),
    index("project_member_user_idx").on(t.userId),
  ],
);

/**
 * A technician is a subject of record, not necessarily an account holder — plan §6.5
 * allows third-party technicians who never log in but must still be named on events.
 */
export const technician = pgTable(
  "technician",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").references(() => user.id),
    organisationId: uuid("organisation_id")
      .notNull()
      .references(() => organisation.id),
    fullName: text("full_name").notNull(),
    technicianReference: text("technician_reference").notNull(),
    licenceReference: text("licence_reference"),
    /** REQ-13 — checked against the recovery date, not against today. */
    licenceExpiry: date("licence_expiry"),
    phone: text("phone"),
    email: text("email"),
    status: entityStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("technician_reference_unique").on(t.organisationId, t.technicianReference),
  ],
);
