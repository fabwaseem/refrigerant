/**
 * Domain types for the refrigerant MRV platform.
 *
 * These mirror the entity model in the MVP plan §6. They are deliberately
 * shaped the way the eventual database will be, so that swapping the seeded
 * module for real queries is a data-source change rather than a UI rewrite.
 *
 * The important structural commitment: a container's balance is NEVER a stored
 * field. It is derived from the movement ledger (plan §7.1, §28). The seed data
 * therefore contains events, and balances are computed from them.
 */

export type RefrigerantCode = "R134a" | "R22" | "R410A" | "R32" | "R404A" | "Mixed";

export type Refrigerant = {
  code: RefrigerantCode;
  name: string;
  gwp: number;
  category: "HFC" | "HCFC" | "Blend";
  eligible: boolean;
};

export type Organisation = {
  id: string;
  name: string;
  type:
    | "Project proponent"
    | "Collection partner"
    | "Aggregation facility"
    | "Laboratory"
    | "Transporter"
    | "Destruction facility"
    | "Verifier";
  country: string;
  status: string;
};

export type Technician = {
  id: string;
  name: string;
  reference: string;
  organisationId: string;
  licence: string;
  licenceExpiry: string;
  status: string;
};

export type CollectionPoint = {
  id: string;
  name: string;
  reference: string;
  address: string;
  lat: number;
  lng: number;
  siteType: string;
  status: string;
};

export type Equipment = {
  id: string;
  reference: string;
  collectionPointId: string;
  equipmentType: string;
  manufacturer: string;
  model: string;
  serial: string;
  nameplateRefrigerant: RefrigerantCode;
  nameplateCharge: number;
  status: string;
};

export type ContainerType =
  | "Recovery cylinder"
  | "Transport cylinder"
  | "Aggregation tank";

export type Container = {
  id: string;
  code: string;
  containerType: ContainerType;
  serial: string;
  tareWeight: number;
  capacity: number;
  location: string;
  holder: string;
  status: string;
  commissioned: string;
  lastWeighed?: string;
  /** Declared/expected refrigerant until a lab analysis confirms composition. */
  declaredRefrigerant: RefrigerantCode;
  labConfirmed: boolean;
};

export type EvidenceKind =
  | "Equipment photo"
  | "Nameplate photo"
  | "Recovery setup photo"
  | "Technician attestation"
  | "GPS record"
  | "Weight ticket"
  | "Transport document"
  | "Lab report"
  | "Destruction certificate"
  | "Facility permit";

export type Evidence = {
  id: string;
  entityId: string;
  kind: EvidenceKind;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
  checksum: string;
};

export type RecoveryStatus =
  | "Draft"
  | "Submitted"
  | "Under Review"
  | "Accepted"
  | "Rejected"
  | "Voided";

export type Recovery = {
  id: string;
  reference: string;
  recoveredAt: string;
  technicianId: string;
  collectionPointId: string;
  equipmentId: string;
  refrigerant: RefrigerantCode;
  quantity: number;
  containerId: string;
  activity: "Service" | "Decommissioning";
  reason: string;
  reusedOnsite: boolean;
  lat: number;
  lng: number;
  status: RecoveryStatus;
  attestationSignedAt?: string;
  provenanceTier: "Tier 1" | "Tier 2";
};

/**
 * A material movement event. One event may carry many source and destination
 * lines, which is what makes multi-source consolidation representable
 * (plan §6.13).
 */
export type MovementLine = { containerId: string; quantity: number };

export type MovementType =
  | "Receipt"
  | "Transfer"
  | "Consolidation"
  | "Split"
  | "Relocation"
  | "Dispatch"
  | "Destruction feed";

export type Movement = {
  id: string;
  reference: string;
  movementType: MovementType;
  occurredAt: string;
  operator: string;
  location: string;
  sources: MovementLine[];
  destinations: MovementLine[];
  /** Recorded handling loss, already excluded from destination totals. */
  loss: number;
  status: string;
  notes?: string;
};

export type LabComponent = {
  species: RefrigerantCode;
  concentration: number;
  gwp: number;
};

export type Sample = {
  id: string;
  reference: string;
  containerId: string;
  collectedAt: string;
  collectedBy: string;
  laboratoryId?: string;
  method: string;
  sealReference: string;
  status: string;
  analysis?: {
    reportNumber: string;
    analysedAt: string;
    method: string;
    accredited: boolean;
    components: LabComponent[];
    effectiveGwp: number;
    moisturePpm: number;
    residuePercent: number;
    eligibleMassPercent: number;
  };
};

export type ShipmentLine = {
  containerId: string;
  dispatchNet: number;
  receivedNet?: number;
};

export type Shipment = {
  id: string;
  reference: string;
  originFacility: string;
  destinationFacilityId: string;
  transporter: string;
  vehicleReference: string;
  transportDocument: string;
  dispatchedAt: string;
  receivedAt?: string;
  status: string;
  lines: ShipmentLine[];
};

export type DestructionFacility = {
  id: string;
  name: string;
  organisationId: string;
  address: string;
  country: string;
  permitReference: string;
  permitExpiry: string;
  technology: string;
  dre: number;
  validationStatus: string;
  validatedAt: string;
};

export type Destruction = {
  id: string;
  reference: string;
  facilityId: string;
  destroyedAt: string;
  batchReference: string;
  shipmentId: string;
  feedQuantity: number;
  eligibleQuantity: number;
  destroyedQuantity: number;
  residualQuantity: number;
  destructionEfficiency: number;
  certificateReference?: string;
  status: string;
  approvedBy?: string;
  lockedAt?: string;
};

export type ExceptionRecord = {
  id: string;
  reference: string;
  exceptionType: string;
  severity: "High" | "Medium" | "Low";
  entityType: string;
  entityId: string;
  entityLabel: string;
  description: string;
  detail?: { label: string; value: string }[];
  detectedAt: string;
  assignedTo: string;
  status: string;
  resolution?: string;
  resolvedAt?: string;
};

export type AuditEvent = {
  id: string;
  occurredAt: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
  ipAddress: string;
};

export type ReportingPeriod = {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  lockedAt?: string;
  lockedBy?: string;
};

export type Project = {
  id: string;
  code: string;
  name: string;
  proponent: string;
  methodology: string;
  methodologyVersion: string;
  country: string;
  startDate: string;
  endDate: string;
  status: string;
  defaultUnit: string;
  timezone: string;
  manager: string;
  /** Configurable tolerances — never hard-coded (plan §3.7, §9.4). */
  tolerances: {
    receiptKg: number;
    transferKg: number;
    shipmentPercent: number;
    compositionPercent: number;
  };
};
