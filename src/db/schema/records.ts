import { sql } from "drizzle-orm";
import {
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
import { organisation, project, reportingPeriod } from "./core";
import { container, destructionFacility, refrigerant } from "./master";
import {
  analysisStatus,
  destructionStatus,
  sampleStatus,
  shipmentStatus,
} from "./enums";

const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });
const pct = (name: string) => numeric(name, { precision: 6, scale: 3 });

/* ==========================================================================
   SAMPLING & LABORATORY
   ========================================================================== */

export const sample = pgTable(
  "sample",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sampleReference: text("sample_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    sourceContainerId: uuid("source_container_id")
      .notNull()
      .references(() => container.id),
    sampleQuantity: qty("sample_quantity"),
    sampledAt: timestamp("sampled_at", { withTimezone: true }).notNull(),
    sampledBy: text("sampled_by").references(() => user.id),
    sampledByName: text("sampled_by_name"),
    laboratoryOrganisationId: uuid("laboratory_organisation_id").references(
      () => organisation.id,
    ),
    samplingMethod: text("sampling_method"),
    /** REQ-50 — ties the physical seal to the record. */
    sealReference: text("seal_reference"),
    status: sampleStatus("status").notNull().default("created"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("sample_reference_unique").on(t.projectId, t.sampleReference),
    index("sample_container_idx").on(t.sourceContainerId),
  ],
);

/**
 * Analyses are append-only and versioned: a revised result inserts a new row pointing
 * at the one it replaces (REQ-58). The old row is never edited.
 */
export const labAnalysis = pgTable(
  "lab_analysis",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sampleId: uuid("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "restrict" }),
    laboratoryOrganisationId: uuid("laboratory_organisation_id").references(
      () => organisation.id,
    ),
    laboratoryReportNumber: text("laboratory_report_number"),
    analysisDate: date("analysis_date"),
    analysisMethod: text("analysis_method"),
    accreditationStatus: text("accreditation_status"),

    /** Recomputed server-side from components — never trusted from input (REQ-54). */
    effectiveGwp: numeric("effective_gwp", { precision: 10, scale: 2 }),
    moistureResultPpm: numeric("moisture_result_ppm", { precision: 10, scale: 2 }),
    residueResultPercent: pct("residue_result_percent"),
    eligibleMassPercent: pct("eligible_mass_percent"),

    resultStatus: analysisStatus("result_status").notNull().default("draft"),
    deviations: text("deviations"),
    reportFileId: uuid("report_file_id"),

    version: integer("version").notNull().default(1),
    supersedesId: uuid("supersedes_id"),

    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: text("accepted_by").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    index("lab_analysis_sample_idx").on(t.sampleId),
    check(
      "eligible_mass_is_a_percentage",
      sql`${t.eligibleMassPercent} IS NULL OR (${t.eligibleMassPercent} >= 0 AND ${t.eligibleMassPercent} <= 100)`,
    ),
  ],
);

export const labComponent = pgTable(
  "lab_component",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    labAnalysisId: uuid("lab_analysis_id")
      .notNull()
      .references(() => labAnalysis.id, { onDelete: "cascade" }),
    refrigerantId: uuid("refrigerant_id").references(() => refrigerant.id),
    speciesCode: text("species_code").notNull(),
    concentrationPercent: pct("concentration_percent").notNull(),
  },
  (t) => [
    index("lab_component_analysis_idx").on(t.labAnalysisId),
    check(
      "concentration_is_a_percentage",
      sql`${t.concentrationPercent} >= 0 AND ${t.concentrationPercent} <= 100`,
    ),
  ],
);

/* ==========================================================================
   SHIPMENT & DESTRUCTION
   ========================================================================== */

export const shipment = pgTable(
  "shipment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentReference: text("shipment_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    originOrganisationId: uuid("origin_organisation_id").references(
      () => organisation.id,
    ),
    destinationFacilityId: uuid("destination_facility_id")
      .notNull()
      .references(() => destructionFacility.id),
    transporterOrganisationId: uuid("transporter_organisation_id").references(
      () => organisation.id,
    ),
    dispatchDate: timestamp("dispatch_date", { withTimezone: true }),
    receiptDate: timestamp("receipt_date", { withTimezone: true }),
    status: shipmentStatus("status").notNull().default("draft"),
    transportDocumentReference: text("transport_document_reference"),
    vehicleReference: text("vehicle_reference"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("shipment_reference_unique").on(t.projectId, t.shipmentReference),
    index("shipment_facility_idx").on(t.destinationFacilityId),
  ],
);

export const shipmentLine = pgTable(
  "shipment_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipment.id, { onDelete: "cascade" }),
    containerId: uuid("container_id")
      .notNull()
      .references(() => container.id),
    dispatchGrossWeight: qty("dispatch_gross_weight"),
    dispatchNetWeight: qty("dispatch_net_weight").notNull(),
    receivedGrossWeight: qty("received_gross_weight"),
    receivedNetWeight: qty("received_net_weight"),
    weightUnit: text("weight_unit").notNull().default("kg"),
  },
  (t) => [
    unique("shipment_line_unique").on(t.shipmentId, t.containerId),
    index("shipment_line_container_idx").on(t.containerId),
    check("shipment_dispatch_non_negative", sql`${t.dispatchNetWeight} >= 0`),
  ],
);

export const destructionEvent = pgTable(
  "destruction_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    destructionReference: text("destruction_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    reportingPeriodId: uuid("reporting_period_id").references(() => reportingPeriod.id),
    destructionFacilityId: uuid("destruction_facility_id")
      .notNull()
      .references(() => destructionFacility.id),
    shipmentId: uuid("shipment_id").references(() => shipment.id),
    /** Eligibility basis — REQ-55. */
    labAnalysisId: uuid("lab_analysis_id").references(() => labAnalysis.id),

    destructionDate: timestamp("destruction_date", { withTimezone: true }).notNull(),
    batchReference: text("batch_reference"),

    feedQuantity: qty("feed_quantity").notNull().default("0"),
    eligibleQuantity: qty("eligible_quantity").notNull().default("0"),
    destroyedQuantity: qty("destroyed_quantity").notNull().default("0"),
    residualQuantity: qty("residual_quantity").notNull().default("0"),
    quantityUnit: text("quantity_unit").notNull().default("kg"),
    destructionEfficiency: numeric("destruction_efficiency", {
      precision: 7,
      scale: 4,
    }),

    certificateReference: text("certificate_reference"),
    status: destructionStatus("status").notNull().default("draft"),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("destruction_reference_unique").on(t.projectId, t.destructionReference),
    /* REQ-65 — the database refuses to destroy more than was eligible,
       and refuses eligibility greater than what was actually fed. */
    check("destroyed_within_eligible", sql`${t.destroyedQuantity} <= ${t.eligibleQuantity}`),
    check("eligible_within_feed", sql`${t.eligibleQuantity} <= ${t.feedQuantity}`),
    check("destruction_quantities_non_negative", sql`${t.feedQuantity} >= 0`),
  ],
);
