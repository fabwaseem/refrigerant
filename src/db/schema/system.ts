import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { project } from "./core";
import {
  documentType,
  evidenceStatus,
  exceptionSeverity,
  exceptionStatus,
  resolutionType,
} from "./enums";

/**
 * Evidence files.
 *
 * `(entityType, entityId)` is polymorphic and deliberately not a foreign key — evidence
 * attaches to a dozen entity types, and a nullable FK column per type is worse. The
 * integrity that a constraint would give is asserted by a test instead.
 *
 * Files are never replaced in place: a replacement inserts a new row pointing at the one
 * it supersedes, and the original is retained (REQ-73).
 */
export const evidenceFile = pgTable(
  "evidence_file",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),

    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    documentType: documentType("document_type").notNull(),

    filename: text("filename").notNull(),
    /** Opaque storage key; the driver decides the layout. */
    storageKey: text("storage_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    fileSize: bigint("file_size", { mode: "number" }).notNull(),
    /** REQ-72 — computed on upload, before the row is written. */
    checksumSha256: text("checksum_sha256").notNull(),

    uploadedBy: text("uploaded_by").references(() => user.id),
    uploadedByName: text("uploaded_by_name"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),

    version: integer("version").notNull().default(1),
    supersedesId: uuid("supersedes_id"),
    status: evidenceStatus("status").notNull().default("active"),

    metadata: jsonb("metadata"),
  },
  (t) => [
    index("evidence_entity_idx").on(t.entityType, t.entityId),
    index("evidence_project_idx").on(t.projectId, t.documentType),
  ],
);

export const exception = pgTable(
  "exception",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    exceptionReference: text("exception_reference").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),

    exceptionType: text("exception_type").notNull(),
    /** Drives whether a reporting period may lock (LINEAGE spec §4.4). */
    severity: exceptionSeverity("severity").notNull(),

    affectedEntityType: text("affected_entity_type").notNull(),
    affectedEntityId: uuid("affected_entity_id"),
    affectedEntityLabel: text("affected_entity_label"),

    description: text("description").notNull(),
    /** Structured comparison values: expected vs measured vs tolerance. */
    detail: jsonb("detail"),

    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    assignedTo: text("assigned_to").references(() => user.id),

    status: exceptionStatus("status").notNull().default("open"),
    resolutionType: resolutionType("resolution_type"),
    resolutionNote: text("resolution_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by").references(() => user.id),
  },
  (t) => [
    index("exception_project_status_idx").on(t.projectId, t.status, t.severity),
    index("exception_entity_idx").on(t.affectedEntityType, t.affectedEntityId),
  ],
);

/**
 * Append-only audit trail.
 *
 * The application database role is granted INSERT and SELECT only — no UPDATE, no
 * DELETE (see migration `0001_audit_guards.sql`). `actorLabel` duplicates the user's
 * name at the time of the action so that history stays readable even if the account is
 * later removed or renamed.
 */
export const auditEvent = pgTable(
  "audit_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").references(() => project.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),

    actorUserId: text("actor_user_id").references(() => user.id),
    actorLabel: text("actor_label").notNull(),

    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),

    previousValue: jsonb("previous_value"),
    newValue: jsonb("new_value"),
    reason: text("reason"),

    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("audit_project_time_idx").on(t.projectId, t.occurredAt),
    index("audit_entity_idx").on(t.entityType, t.entityId),
    index("audit_actor_idx").on(t.actorUserId),
    index("audit_action_idx").on(t.action),
  ],
);
