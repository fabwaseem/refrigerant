import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { organisation, project } from "./core";
import {
  containerStatus,
  containerType,
  entityStatus,
  refrigerantCategory,
} from "./enums";

const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });
const coord = (name: string) => numeric(name, { precision: 9, scale: 6 });

/**
 * Refrigerant master data, versioned by methodology.
 *
 * GWP is a column rather than a constant because assessment-report revisions change
 * these values, and a destruction event must retain the figure that applied when its
 * eligibility was assessed (REQ-54).
 */
export const refrigerant = pgTable(
  "refrigerant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    refrigerantCode: text("refrigerant_code").notNull(),
    refrigerantName: text("refrigerant_name").notNull(),
    category: refrigerantCategory("category").notNull(),
    gwp: numeric("gwp", { precision: 10, scale: 2 }).notNull(),
    eligible: boolean("eligible").notNull().default(true),
    methodologyVersion: text("methodology_version").notNull(),
    effectiveFrom: date("effective_from"),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("refrigerant_code_version_unique").on(
      t.refrigerantCode,
      t.methodologyVersion,
    ),
    check("refrigerant_gwp_non_negative", sql`${t.gwp} >= 0`),
  ],
);

export const collectionPoint = pgTable(
  "collection_point",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    organisationId: uuid("organisation_id").references(() => organisation.id),
    name: text("name").notNull(),
    siteReference: text("site_reference").notNull(),
    address: text("address"),
    latitude: coord("latitude"),
    longitude: coord("longitude"),
    country: text("country"),
    siteType: text("site_type"),
    contactPerson: text("contact_person"),
    status: entityStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("collection_point_reference_unique").on(t.projectId, t.siteReference),
    index("collection_point_project_idx").on(t.projectId),
  ],
);

export const equipment = pgTable(
  "equipment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    collectionPointId: uuid("collection_point_id")
      .notNull()
      .references(() => collectionPoint.id),
    equipmentReference: text("equipment_reference").notNull(),
    equipmentType: text("equipment_type").notNull(),
    manufacturer: text("manufacturer"),
    model: text("model"),
    serialNumber: text("serial_number"),
    nameplateRefrigerantId: uuid("nameplate_refrigerant_id").references(
      () => refrigerant.id,
    ),
    nameplateCharge: qty("nameplate_charge"),
    chargeUnit: text("charge_unit").notNull().default("kg"),
    operationalStatus: text("operational_status"),
    serviceReason: text("service_reason"),
    status: entityStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("equipment_reference_unique").on(t.projectId, t.equipmentReference),
    /* Duplicate serials are flagged, not blocked — manufacturers reuse serials
       across product lines, so a unique constraint would reject valid data. */
    index("equipment_serial_idx").on(t.projectId, t.serialNumber),
    check("equipment_charge_positive", sql`${t.nameplateCharge} IS NULL OR ${t.nameplateCharge} > 0`),
  ],
);

export const container = pgTable(
  "container",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    containerCode: text("container_code").notNull(),
    /** Opaque token — the QR encodes only this, never quantities (plan §21). */
    qrToken: text("qr_token").notNull().unique(),
    ownerOrganisationId: uuid("owner_organisation_id").references(() => organisation.id),
    containerType: containerType("container_type").notNull(),
    serialNumber: text("serial_number"),
    tareWeight: qty("tare_weight").notNull(),
    tareWeightUnit: text("tare_weight_unit").notNull().default("kg"),
    maximumCapacity: qty("maximum_capacity").notNull(),
    capacityUnit: text("capacity_unit").notNull().default("kg"),

    /* Presentation caches. NEVER read when computing balances or lineage —
       those derive from the movement ledger alone (DATA_MODEL §4.3). */
    currentLocationId: uuid("current_location_id").references(() => collectionPoint.id),
    currentHolderOrgId: uuid("current_holder_org_id").references(() => organisation.id),
    status: containerStatus("status").notNull().default("empty"),

    commissioningDate: date("commissioning_date"),
    lastInspectionDate: date("last_inspection_date"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("container_code_unique").on(t.projectId, t.containerCode),
    index("container_project_idx").on(t.projectId),
    check("container_tare_positive", sql`${t.tareWeight} > 0`),
    check("container_capacity_positive", sql`${t.maximumCapacity} > 0`),
  ],
);

export const destructionFacility = pgTable("destruction_facility", {
  id: uuid("id").primaryKey().defaultRandom(),
  organisationId: uuid("organisation_id")
    .notNull()
    .references(() => organisation.id),
  facilityName: text("facility_name").notNull(),
  address: text("address"),
  country: text("country").notNull(),
  permitReference: text("permit_reference"),
  /** REQ-60 — validated against the destruction date, not against today. */
  permitExpiry: date("permit_expiry"),
  destructionTechnology: text("destruction_technology"),
  dre: numeric("dre", { precision: 7, scale: 4 }),
  validationStatus: text("validation_status"),
  validationDate: date("validation_date"),
  status: entityStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
