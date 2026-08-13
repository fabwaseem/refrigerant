import { pgEnum } from "drizzle-orm/pg-core";

/**
 * Controlled vocabularies.
 *
 * These are database enums rather than free text because DATA_MODEL.md §1 requires
 * the database to enforce what it can, and because plan §28 forbids representing
 * operational state as uncontrolled strings.
 */

export const organisationType = pgEnum("organisation_type", [
  "proponent",
  "collection_partner",
  "aggregation_facility",
  "laboratory",
  "transporter",
  "destruction_facility",
  "verifier",
]);

export const entityStatus = pgEnum("entity_status", [
  "active",
  "suspended",
  "closed",
]);

export const projectStatus = pgEnum("project_status", [
  "draft",
  "active",
  "suspended",
  "reporting",
  "verification",
  "closed",
]);

export const reportingPeriodStatus = pgEnum("reporting_period_status", [
  "open",
  "under_review",
  "locked",
  "submitted",
  "verified",
]);

/** Roles are per project membership, never global (MVP_WORKFLOW_AND_SCREEN_MAP §2). */
export const projectRole = pgEnum("project_role", [
  "admin",
  "project_manager",
  "technician",
  "facility_operator",
  "laboratory",
  "destruction_facility",
  "verifier",
]);

export const memberStatus = pgEnum("member_status", ["active", "revoked"]);

export const refrigerantCategory = pgEnum("refrigerant_category", [
  "hfc",
  "hcfc",
  "cfc",
  "blend",
]);

export const containerType = pgEnum("container_type", [
  "recovery_cylinder",
  "transport_cylinder",
  "storage_cylinder",
  "drum",
  "aggregation_tank",
  "destruction_feed",
]);

export const containerStatus = pgEnum("container_status", [
  "empty",
  "in_use",
  "in_transfer",
  "stored",
  "in_transit",
  "sampled",
  "dispatched",
  "at_destruction",
  "closed",
  "damaged",
]);

export const recoveryActivity = pgEnum("recovery_activity", [
  "service",
  "decommissioning",
]);

export const recoveryStatus = pgEnum("recovery_status", [
  "draft",
  "submitted",
  "under_review",
  "accepted",
  "rejected",
  "corrected",
  "voided",
]);

/** Every physical act that moves or measures material. */
export const materialEventType = pgEnum("material_event_type", [
  "recovery_input",
  "receipt",
  "weigh",
  "transfer",
  "consolidation",
  "split",
  "relocation",
  "sample_withdrawal",
  "leakage",
  "adjustment",
  "dispatch",
  "receipt_at_destruction",
  "destruction_feed",
  "correction",
]);

export const materialEventStatus = pgEnum("material_event_status", [
  "draft",
  "posted",
  "voided",
]);

export const sampleStatus = pgEnum("sample_status", [
  "created",
  "collected",
  "in_transit",
  "at_lab",
  "analysed",
  "accepted",
  "rejected",
]);

export const analysisStatus = pgEnum("analysis_status", [
  "draft",
  "submitted",
  "accepted",
  "rejected",
  "superseded",
]);

export const shipmentStatus = pgEnum("shipment_status", [
  "draft",
  "in_transit",
  "received",
  "closed",
]);

export const destructionStatus = pgEnum("destruction_status", [
  "draft",
  "pending_certificate",
  "approved",
  "locked",
]);

export const documentType = pgEnum("document_type", [
  "equipment_photo",
  "nameplate_photo",
  "recovery_photo",
  "attestation",
  "weight_ticket",
  "calibration_certificate",
  "transport_document",
  "lab_report",
  "lab_accreditation",
  "facility_permit",
  "facility_validation",
  "destruction_certificate",
  "exception_evidence",
  "other",
]);

export const evidenceStatus = pgEnum("evidence_status", [
  "active",
  "superseded",
  "quarantined",
]);

/** Severity drives whether a period can lock (LINEAGE_AND_MASS_BALANCE_SPEC §4.4). */
export const exceptionSeverity = pgEnum("exception_severity", [
  "informational",
  "warning",
  "material",
  "blocking",
]);

export const exceptionStatus = pgEnum("exception_status", [
  "open",
  "assigned",
  "under_review",
  "resolved",
  "void",
]);

export const resolutionType = pgEnum("resolution_type", [
  "corrected_source_record",
  "approved_loss",
  "accepted_with_justification",
  "voided_transaction",
]);
