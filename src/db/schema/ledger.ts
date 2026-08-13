import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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
import { project, reportingPeriod, technician } from "./core";
import { collectionPoint, container, equipment, refrigerant } from "./master";
import {
  materialEventStatus,
  materialEventType,
  recoveryActivity,
  recoveryStatus,
} from "./enums";

const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });
const coord = (name: string) => numeric(name, { precision: 9, scale: 6 });

/* ==========================================================================
   RECOVERY — a claim, not yet an accounting entry
   ========================================================================== */

/**
 * A recovery event is a *claim* by a technician. It becomes mass in the ledger only
 * when it reaches `accepted`, at which point a `material_event` is posted and linked
 * through `materialEventId`. That is why the link is nullable.
 */
export const recoveryEvent = pgTable(
  "recovery_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recoveryReference: text("recovery_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    reportingPeriodId: uuid("reporting_period_id").references(() => reportingPeriod.id),

    equipmentId: uuid("equipment_id")
      .notNull()
      .references(() => equipment.id),
    collectionPointId: uuid("collection_point_id")
      .notNull()
      .references(() => collectionPoint.id),
    technicianId: uuid("technician_id")
      .notNull()
      .references(() => technician.id),

    recoveryStartedAt: timestamp("recovery_started_at", { withTimezone: true }),
    recoveryCompletedAt: timestamp("recovery_completed_at", {
      withTimezone: true,
    }).notNull(),

    latitude: coord("latitude"),
    longitude: coord("longitude"),

    refrigerantId: uuid("refrigerant_id").references(() => refrigerant.id),
    quantityRecovered: qty("quantity_recovered").notNull(),
    quantityUnit: text("quantity_unit").notNull().default("kg"),
    destinationContainerId: uuid("destination_container_id")
      .notNull()
      .references(() => container.id),

    activity: recoveryActivity("activity").notNull(),
    serviceReason: text("service_reason"),
    reuseConfirmation: boolean("reuse_confirmation").notNull().default(false),
    existingIncentiveConfirmation: boolean("existing_incentive_confirmation"),
    provenanceTier: text("provenance_tier"),

    status: recoveryStatus("status").notNull().default("draft"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedBy: text("submitted_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => user.id),

    /** Set when the recovery is accepted and its input is posted to the ledger. */
    materialEventId: uuid("material_event_id"),

    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("recovery_reference_unique").on(t.projectId, t.recoveryReference),
    index("recovery_project_status_idx").on(t.projectId, t.status),
    index("recovery_container_idx").on(t.destinationContainerId),
    index("recovery_completed_idx").on(t.recoveryCompletedAt),
    check("recovery_quantity_positive", sql`${t.quantityRecovered} > 0`),
  ],
);

export const attestation = pgTable("attestation", {
  id: uuid("id").primaryKey().defaultRandom(),
  recoveryEventId: uuid("recovery_event_id")
    .notNull()
    .references(() => recoveryEvent.id, { onDelete: "restrict" }),
  attestationType: text("attestation_type").notNull(),
  attestationVersion: text("attestation_version").notNull(),
  /** REQ-20 — the exact declaration text the signer agreed to. */
  declarationTextVersion: text("declaration_text_version").notNull(),
  signedBy: text("signed_by").references(() => user.id),
  signedByName: text("signed_by_name").notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
  signatureData: text("signature_data"),
  evidenceFileId: uuid("evidence_file_id"),
});

/* ==========================================================================
   THE LEDGER
   ========================================================================== */

/**
 * The event header: one physical act.
 *
 * A consolidation that empties four cylinders into one tank is ONE event with five
 * movement lines — not four transfers. Modelling it that way keeps atomicity a
 * database property rather than a convention (LINEAGE_AND_MASS_BALANCE_SPEC §3).
 */
export const materialEvent = pgTable(
  "material_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventReference: text("event_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    reportingPeriodId: uuid("reporting_period_id").references(() => reportingPeriod.id),

    eventType: materialEventType("event_type").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    locationId: uuid("location_id").references(() => collectionPoint.id),

    performedBy: text("performed_by").references(() => user.id),
    /** Free text for external operators who hold no platform account. */
    operatorName: text("operator_name"),

    sourceReference: text("source_reference"),
    notes: text("notes"),

    status: materialEventStatus("status").notNull().default("draft"),
    postedAt: timestamp("posted_at", { withTimezone: true }),

    /** Corrections are new events pointing back at the original (REQ-40). */
    reversesEventId: uuid("reverses_event_id"),

    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: text("voided_by").references(() => user.id),
    voidReason: text("void_reason"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id),
  },
  (t) => [
    unique("material_event_reference_unique").on(t.projectId, t.eventReference),
    /* The hot path for every balance and lineage query. */
    index("material_event_posted_idx").on(t.status, t.voidedAt),
    index("material_event_project_time_idx").on(t.projectId, t.occurredAt),
    index("material_event_type_idx").on(t.projectId, t.eventType),
  ],
);

/**
 * A movement line. Both ends are nullable, and that is deliberate:
 *
 *   source NULL, dest set  → material enters the system (recovery input)
 *   source set,  dest set  → transfer between containers
 *   source set,  dest NULL → material leaves (loss, or destruction feed)
 *   both NULL              → rejected by CHECK
 *
 * One shape covers recovery, receipt, transfer, consolidation, split, loss,
 * adjustment and destruction feed without a special case per operation.
 */
export const materialMovement = pgTable(
  "material_movement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => materialEvent.id, { onDelete: "restrict" }),
    lineNumber: integer("line_number").notNull(),

    sourceContainerId: uuid("source_container_id").references(() => container.id),
    destinationContainerId: uuid("destination_container_id").references(
      () => container.id,
    ),

    quantity: qty("quantity").notNull(),
    unit: text("unit").notNull().default("kg"),
    /** Charged to the source: mass that left and never arrived. */
    lossQuantity: qty("loss_quantity").notNull().default("0"),
    lossReason: text("loss_reason"),

    refrigerantId: uuid("refrigerant_id").references(() => refrigerant.id),

    /** Set on recovery inputs so the ledger line names its originating claim. */
    recoveryEventId: uuid("recovery_event_id").references(() => recoveryEvent.id),
  },
  (t) => [
    unique("movement_line_unique").on(t.eventId, t.lineNumber),
    index("movement_source_idx").on(t.sourceContainerId),
    index("movement_destination_idx").on(t.destinationContainerId),
    index("movement_event_idx").on(t.eventId),
    check(
      "movement_touches_a_container",
      sql`${t.sourceContainerId} IS NOT NULL OR ${t.destinationContainerId} IS NOT NULL`,
    ),
    check(
      "movement_source_not_destination",
      sql`${t.sourceContainerId} IS DISTINCT FROM ${t.destinationContainerId}`,
    ),
    check("movement_quantity_non_negative", sql`${t.quantity} >= 0`),
    check("movement_loss_non_negative", sql`${t.lossQuantity} >= 0`),
  ],
);

export const containerWeighing = pgTable(
  "container_weighing",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    containerId: uuid("container_id")
      .notNull()
      .references(() => container.id),
    eventId: uuid("event_id").references(() => materialEvent.id),

    grossWeight: qty("gross_weight").notNull(),
    tareWeight: qty("tare_weight").notNull(),
    calculatedNetWeight: qty("calculated_net_weight").notNull(),
    weightUnit: text("weight_unit").notNull().default("kg"),

    scaleReference: text("scale_reference"),
    scaleCalibrationReference: text("scale_calibration_reference"),

    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    measuredBy: text("measured_by").references(() => user.id),
    measuredByName: text("measured_by_name"),
    evidenceFileId: uuid("evidence_file_id"),
  },
  (t) => [
    index("weighing_container_idx").on(t.containerId),
    /* REQ-33 — the database refuses a net weight that is not gross minus tare. */
    check(
      "weighing_net_is_gross_minus_tare",
      sql`${t.calculatedNetWeight} = ${t.grossWeight} - ${t.tareWeight}`,
    ),
    check("weighing_gross_non_negative", sql`${t.grossWeight} >= 0`),
  ],
);
