/**
 * Action-level permissions.
 *
 * Plan §33 and §18: permissions are actions, not pages. Hiding a button is not access
 * control, so nothing in this file describes UI — it describes what a role may *do*, and
 * every mutation checks it server-side before touching the database.
 *
 * Source of truth: MVP_WORKFLOW_AND_SCREEN_MAP.md §2.
 */

export const PERMISSIONS = [
  "project.create",
  "project.configure",
  "period.open",
  "period.lock",
  "period.unlock",
  "recovery.create",
  "recovery.submit",
  "recovery.review",
  "recovery.void",
  "container.create",
  "container.weigh",
  "movement.create",
  "movement.reverse",
  "sample.create",
  "analysis.submit",
  "analysis.accept",
  "shipment.create",
  "shipment.dispatch",
  "shipment.receive",
  "destruction.create",
  "destruction.approve",
  "destruction.lock",
  "exception.assign",
  "exception.resolve",
  "evidence.upload",
  "evidence.read",
  "audit.read",
  "report.export",
  "user.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type ProjectRole =
  | "admin"
  | "project_manager"
  | "technician"
  | "facility_operator"
  | "laboratory"
  | "destruction_facility"
  | "verifier";

/**
 * The matrix. A role holds exactly the permissions listed — there is no inheritance,
 * because "manager inherits technician" is how a verifier eventually acquires write
 * access by accident.
 */
const MATRIX: Record<ProjectRole, readonly Permission[]> = {
  admin: PERMISSIONS,

  project_manager: [
    "project.configure",
    "period.open",
    "period.lock",
    "recovery.create",
    "recovery.submit",
    "recovery.review",
    "recovery.void",
    "container.create",
    "movement.create",
    "movement.reverse",
    "sample.create",
    "analysis.submit",
    "analysis.accept",
    "shipment.create",
    "destruction.create",
    "destruction.approve",
    "destruction.lock",
    "exception.assign",
    "exception.resolve",
    "evidence.upload",
    "evidence.read",
    "audit.read",
    "report.export",
    "user.manage",
  ],

  technician: [
    "recovery.create",
    "recovery.submit",
    "evidence.upload",
    "evidence.read",
    "audit.read",
  ],

  facility_operator: [
    "container.create",
    "container.weigh",
    "movement.create",
    "sample.create",
    "shipment.create",
    "shipment.dispatch",
    "exception.resolve",
    "evidence.upload",
    "evidence.read",
    "audit.read",
  ],

  laboratory: [
    "sample.create",
    "analysis.submit",
    "exception.resolve",
    "evidence.upload",
    "evidence.read",
    "audit.read",
  ],

  destruction_facility: [
    "shipment.receive",
    "destruction.create",
    "movement.create",
    "evidence.upload",
    "evidence.read",
    "audit.read",
  ],

  /* Read-only by construction. If a write permission ever appears here, the role has
     stopped being a verifier — asserted in the Phase 1 tests. */
  verifier: ["evidence.read", "audit.read", "report.export"],
};

/**
 * A linear scan of at most 29 strings, run once per mutation. Indexing it would be
 * premature next to the database round trip that follows.
 */
export function roleHasPermission(role: ProjectRole, permission: Permission): boolean {
  return MATRIX[role]?.includes(permission) ?? false;
}

export function permissionsForRole(role: ProjectRole): readonly Permission[] {
  return MATRIX[role] ?? [];
}

/** Every permission that lets a user change stored state. */
export const WRITE_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (p) => !p.endsWith(".read") && p !== "report.export",
);

/**
 * Additional constraints the matrix alone cannot express (footnotes ¹–⁶ in
 * MVP_WORKFLOW_AND_SCREEN_MAP §2). Checked by the service layer alongside the matrix.
 */
export const ROLE_CONSTRAINTS = {
  /** Only these two event types may be posted by a destruction facility user. */
  destructionFacilityEventTypes: [
    "receipt_at_destruction",
    "destruction_feed",
  ] as const,
  /** Facility and lab users may only close an exception this way. */
  restrictedResolutionType: "accepted_with_justification" as const,
  /** Roles whose reads are limited to their own organisation's records. */
  organisationScopedRoles: [
    "technician",
    "facility_operator",
    "laboratory",
    "destruction_facility",
  ] as const satisfies readonly ProjectRole[],
} as const;
