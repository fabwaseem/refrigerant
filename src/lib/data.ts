import type {
  AuditEvent,
  CollectionPoint,
  Container,
  Destruction,
  DestructionFacility,
  Equipment,
  Evidence,
  ExceptionRecord,
  Movement,
  MovementLine,
  MovementType,
  Organisation,
  Project,
  Recovery,
  Refrigerant,
  RefrigerantCode,
  ReportingPeriod,
  Sample,
  Shipment,
  Technician,
} from "./domain";

/**
 * Seeded pilot dataset (MVP plan §25).
 *
 * Everything here is *events*. Container balances, the material-flow chain and
 * every dashboard metric are derived from those events at read time — see
 * `containerBalance` and `materialFlow` below. Nothing in the UI is allowed to
 * display a quantity that the ledger cannot reproduce.
 */

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Deterministic PRNG so the demo dataset is identical on every render/build. */
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ========================================================================== */
/* MASTER DATA                                                                */
/* ========================================================================== */

export const REFRIGERANTS: Refrigerant[] = [
  { code: "R134a", name: "Tetrafluoroethane", gwp: 1430, category: "HFC", eligible: true },
  { code: "R22", name: "Chlorodifluoromethane", gwp: 1810, category: "HCFC", eligible: true },
  { code: "R410A", name: "R-410A blend", gwp: 2088, category: "Blend", eligible: true },
  { code: "R32", name: "Difluoromethane", gwp: 675, category: "HFC", eligible: true },
  { code: "R404A", name: "R-404A blend", gwp: 3922, category: "Blend", eligible: true },
  { code: "Mixed", name: "Mixed / unconfirmed", gwp: 0, category: "Blend", eligible: false },
];

export const gwpFor = (code: RefrigerantCode) =>
  REFRIGERANTS.find((r) => r.code === code)?.gwp ?? 0;

export const ORGANISATIONS: Organisation[] = [
  { id: "org-1", name: "Meridian Climate Holdings", type: "Project proponent", country: "United Arab Emirates", status: "Active" },
  { id: "org-2", name: "Gulf Cooling Services", type: "Collection partner", country: "United Arab Emirates", status: "Active" },
  { id: "org-3", name: "Emirates Refrigeration Partners", type: "Collection partner", country: "United Arab Emirates", status: "Active" },
  { id: "org-4", name: "Al Quoz Aggregation Facility", type: "Aggregation facility", country: "United Arab Emirates", status: "Active" },
  { id: "org-5", name: "SGS Abu Dhabi", type: "Laboratory", country: "United Arab Emirates", status: "Active" },
  { id: "org-6", name: "Nakheel Bulk Logistics", type: "Transporter", country: "United Arab Emirates", status: "Active" },
  { id: "org-7", name: "ABC Refrigerant Destruction", type: "Destruction facility", country: "United Arab Emirates", status: "Active" },
  { id: "org-8", name: "Vantage Assurance", type: "Verifier", country: "United Kingdom", status: "Active" },
];

export const PROJECT: Project = {
  id: "prj-1",
  code: "UAE-RFG-001",
  name: "UAE Refrigerant Recovery Pilot",
  proponent: "Meridian Climate Holdings",
  methodology: "Isometric HFC & ODS Recovery and Destruction",
  methodologyVersion: "1.0",
  country: "United Arab Emirates",
  startDate: "2026-03-01",
  endDate: "2026-08-31",
  status: "Active",
  defaultUnit: "kg",
  timezone: "Asia/Dubai",
  manager: "Layla Hassan",
  tolerances: {
    receiptKg: 0.5,
    transferKg: 0.3,
    shipmentPercent: 0.25,
    compositionPercent: 2,
  },
};

export const REPORTING_PERIODS: ReportingPeriod[] = [
  { id: "rp-1", periodStart: "2026-03-01", periodEnd: "2026-08-31", status: "Under Review" },
  { id: "rp-0", periodStart: "2025-09-01", periodEnd: "2026-02-28", status: "Verified", lockedAt: "2026-03-14T09:20:00+04:00", lockedBy: "Layla Hassan" },
];

export const CURRENT_PERIOD = REPORTING_PERIODS[0];

export const TECHNICIANS: Technician[] = [
  { id: "tec-1", name: "Ahmed Khan", reference: "TEC-0041", organisationId: "org-2", licence: "UAE-RAC-88213", licenceExpiry: "2027-04-30", status: "Active" },
  { id: "tec-2", name: "Bilal Rahman", reference: "TEC-0042", organisationId: "org-2", licence: "UAE-RAC-88407", licenceExpiry: "2026-11-15", status: "Active" },
  { id: "tec-3", name: "Fatima Al Suwaidi", reference: "TEC-0043", organisationId: "org-3", licence: "UAE-RAC-90112", licenceExpiry: "2028-01-22", status: "Active" },
  { id: "tec-4", name: "Rajesh Kumar", reference: "TEC-0044", organisationId: "org-3", licence: "UAE-RAC-90455", licenceExpiry: "2026-09-30", status: "Active" },
  { id: "tec-5", name: "Omar Haddad", reference: "TEC-0045", organisationId: "org-2", licence: "UAE-RAC-91008", licenceExpiry: "2027-07-18", status: "Suspended" },
];

export const COLLECTION_POINTS: CollectionPoint[] = [
  { id: "cp-1", name: "Dubai Mall HVAC Facility", reference: "SITE-0081", address: "Financial Centre Rd, Downtown Dubai", lat: 25.1972, lng: 55.2744, siteType: "Commercial retail", status: "Active" },
  { id: "cp-2", name: "Sharjah Industrial Park", reference: "SITE-0082", address: "Industrial Area 12, Sharjah", lat: 25.3212, lng: 55.4109, siteType: "Industrial", status: "Active" },
  { id: "cp-3", name: "Abu Dhabi Corniche Tower", reference: "SITE-0083", address: "Corniche Rd West, Abu Dhabi", lat: 24.4764, lng: 54.3379, siteType: "Commercial office", status: "Active" },
  { id: "cp-4", name: "Al Quoz Cold Store", reference: "SITE-0084", address: "Al Quoz Industrial 3, Dubai", lat: 25.1341, lng: 55.2306, siteType: "Cold chain", status: "Active" },
  { id: "cp-5", name: "Jebel Ali Logistics Hub", reference: "SITE-0085", address: "JAFZA South, Jebel Ali", lat: 24.9857, lng: 55.0271, siteType: "Warehouse", status: "Active" },
];

type EquipmentSeed = [string, string, string, RefrigerantCode, number, string];

const EQUIPMENT_SEED: EquipmentSeed[] = [
  ["Centrifugal chiller", "Daikin", "WMC-C150", "R134a", 182, "cp-1"],
  ["Centrifugal chiller", "Carrier", "19XR-420", "R134a", 164, "cp-1"],
  ["VRF outdoor unit", "Daikin", "RXYQ-16T", "R410A", 62, "cp-1"],
  ["Ducted split", "Daikin", "FDMF-60", "R410A", 4.2, "cp-1"],
  ["Split AC", "Daikin", "FTKF-35", "R32", 1.5, "cp-1"],
  ["Screw chiller", "Trane", "RTAC-300", "R134a", 148, "cp-2"],
  ["Package unit", "York", "YCAL-0080", "R22", 8.5, "cp-2"],
  ["Package unit", "York", "YCAL-0100", "R22", 11.2, "cp-2"],
  ["Split AC", "LG", "S4-Q18", "R410A", 1.8, "cp-2"],
  ["Cold room condensing", "Bitzer", "LH-84", "R404A", 24, "cp-2"],
  ["Air handling unit", "Carrier", "39CQ-14", "R410A", 6.4, "cp-3"],
  ["VRF outdoor unit", "Mitsubishi", "PUHY-P350", "R410A", 48, "cp-3"],
  ["Split AC", "Mitsubishi", "MSZ-AP25", "R32", 1.2, "cp-3"],
  ["Ducted split", "Carrier", "42QCX-045", "R410A", 3.9, "cp-3"],
  ["Cold room condensing", "Bitzer", "LH-114", "R404A", 32, "cp-4"],
  ["Cold room condensing", "Copeland", "ZB-58", "R404A", 18.5, "cp-4"],
  ["Blast freezer", "Bitzer", "BF-220", "R404A", 41, "cp-4"],
  ["Screw chiller", "Trane", "RTAA-200", "R22", 96, "cp-4"],
  ["Package unit", "York", "YCAL-0060", "R22", 7.1, "cp-5"],
  ["VRF outdoor unit", "Daikin", "RXYQ-20T", "R410A", 74, "cp-5"],
];

export const EQUIPMENT: Equipment[] = EQUIPMENT_SEED.map(
  ([equipmentType, manufacturer, model, refrigerant, charge, cp], i) => ({
    id: `eq-${i + 1}`,
    reference: `EQ-${String(400 + i * 7).padStart(5, "0")}`,
    collectionPointId: cp,
    equipmentType,
    manufacturer,
    model,
    serial: String(940000 + i * 4127),
    nameplateRefrigerant: refrigerant,
    nameplateCharge: charge,
    status: i % 9 === 0 ? "Decommissioned" : "Operational",
  }),
);

/* -------------------------------------------------------------------------- */
/* Containers                                                                  */
/* -------------------------------------------------------------------------- */

export const CONTAINERS: Container[] = [
  ...Array.from({ length: 15 }, (_, i): Container => {
    const n = 81 + i;
    return {
      id: `ctr-${n}`,
      code: `C-${String(n).padStart(4, "0")}`,
      containerType: i >= 12 ? "Transport cylinder" : "Recovery cylinder",
      serial: `CYL-${10200 + i * 11}`,
      tareWeight: i >= 12 ? 18.4 : 12.2,
      capacity: i >= 12 ? 68 : 50,
      location: "—",
      holder: "—",
      status: "Active",
      commissioned: "2026-02-18",
      declaredRefrigerant: "Mixed",
      labConfirmed: false,
    };
  }),
  {
    id: "ctr-t4",
    code: "T-0004",
    containerType: "Aggregation tank",
    serial: "TNK-40041",
    tareWeight: 182,
    capacity: 500,
    location: "ABC Refrigerant Destruction",
    holder: "ABC Refrigerant Destruction",
    status: "Closed",
    commissioned: "2026-01-09",
    lastWeighed: "2026-08-09T08:40:00+04:00",
    declaredRefrigerant: "Mixed",
    labConfirmed: true,
  },
  {
    id: "ctr-t7",
    code: "T-0007",
    containerType: "Aggregation tank",
    serial: "TNK-40072",
    tareWeight: 182,
    capacity: 500,
    location: "Al Quoz Aggregation Facility",
    holder: "Al Quoz Aggregation Facility",
    status: "Sampled",
    commissioned: "2026-01-09",
    lastWeighed: "2026-08-11T14:05:00+04:00",
    declaredRefrigerant: "Mixed",
    labConfirmed: false,
  },
];

const containerByCode = new Map(CONTAINERS.map((c) => [c.code, c]));
export const containerById = new Map(CONTAINERS.map((c) => [c.id, c]));
export const ctr = (code: string) => containerByCode.get(code)!;

/* ========================================================================== */
/* RECOVERY EVENTS                                                            */
/* ========================================================================== */

const REASONS = [
  "Equipment replacement",
  "End-of-life decommissioning",
  "Compressor failure",
  "Scheduled major service",
  "Retrofit to low-GWP",
  "Leak repair",
];

/**
 * Cylinders are filled in waves so that consolidation has coherent inputs:
 * wave A feeds tank T-0004 (already destroyed), wave B feeds T-0007 (in
 * progress), wave C is still in the field.
 */
const FILL_PLAN: { container: string; equipment: number[]; day: number }[] = [
  { container: "C-0081", equipment: [0, 3, 4], day: 12 },
  { container: "C-0082", equipment: [1, 2], day: 19 },
  { container: "C-0083", equipment: [5, 6, 7], day: 26 },
  { container: "C-0084", equipment: [9, 8, 10], day: 33 },
  { container: "C-0085", equipment: [11, 12, 13], day: 41 },
  { container: "C-0086", equipment: [17, 18], day: 48 },
  { container: "C-0087", equipment: [14, 15], day: 55 },
  { container: "C-0088", equipment: [16, 19], day: 62 },
  { container: "C-0089", equipment: [0, 5], day: 76 },
  { container: "C-0090", equipment: [2, 11, 19], day: 83 },
  { container: "C-0091", equipment: [9, 14, 16], day: 90 },
  { container: "C-0092", equipment: [6, 7, 18], day: 97 },
  { container: "C-0093", equipment: [3, 4, 12], day: 118 },
  { container: "C-0094", equipment: [10, 13, 8], day: 125 },
  { container: "C-0095", equipment: [15, 1], day: 132 },
];

const PERIOD_START = new Date("2026-03-01T00:00:00+04:00").getTime();
const DAY_MS = 86_400_000;

function isoAt(dayOffset: number, hour: number, minute: number) {
  const d = new Date(PERIOD_START + dayOffset * DAY_MS);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export const RECOVERIES: Recovery[] = (() => {
  const rand = mulberry32(20260813);
  const out: Recovery[] = [];
  let seq = 201;

  FILL_PLAN.forEach((fill, fillIndex) => {
    fill.equipment.forEach((equipmentIndex, j) => {
      const equipment = EQUIPMENT[equipmentIndex];
      // Recovered mass lands below nameplate charge — real systems leak and
      // retain residue, and a dataset where they never do is not credible.
      const yieldRatio = 0.74 + rand() * 0.2;
      const quantity = round1(equipment.nameplateCharge * yieldRatio);
      const technician = TECHNICIANS[(fillIndex + j) % 4];
      const site = COLLECTION_POINTS.find(
        (c) => c.id === equipment.collectionPointId,
      )!;
      const day = fill.day + j;
      const recoveredAt = isoAt(day, 8 + ((fillIndex + j) % 7), (j * 17 + 5) % 60);

      // A small number of records are deliberately left imperfect so the
      // exception and readiness machinery has something real to catch.
      const isFlagged = seq === 219 || seq === 231;
      const isDraft = seq === 237;

      out.push({
        id: `rec-${seq}`,
        reference: `R-${String(seq).padStart(4, "0")}`,
        recoveredAt,
        technicianId: technician.id,
        collectionPointId: site.id,
        equipmentId: equipment.id,
        refrigerant: equipment.nameplateRefrigerant,
        quantity,
        containerId: ctr(fill.container).id,
        activity: equipment.nameplateCharge > 40 ? "Decommissioning" : "Service",
        reason: REASONS[(fillIndex + j) % REASONS.length],
        reusedOnsite: false,
        lat: round1000(site.lat + (rand() - 0.5) * 0.004),
        lng: round1000(site.lng + (rand() - 0.5) * 0.004),
        status: isDraft ? "Draft" : isFlagged ? "Under Review" : "Accepted",
        attestationSignedAt: isDraft
          ? undefined
          : isoAt(day, 8 + ((fillIndex + j) % 7), ((j * 17 + 5) % 60) + 4),
        provenanceTier: equipment.nameplateCharge > 40 ? "Tier 1" : "Tier 2",
      });
      seq += 1;
    });
  });

  return out;
})();

function round1000(n: number) {
  return Math.round(n * 10000) / 10000;
}

export const recoveryById = new Map(RECOVERIES.map((r) => [r.id, r]));

/** Recovery inputs are the only way mass enters the system. */
const recoveryInflow = new Map<string, number>();
for (const r of RECOVERIES) {
  if (r.status === "Draft" || r.status === "Voided") continue;
  recoveryInflow.set(
    r.containerId,
    round1((recoveryInflow.get(r.containerId) ?? 0) + r.quantity),
  );
}

/* ========================================================================== */
/* MOVEMENT LEDGER                                                            */
/* ========================================================================== */

/**
 * Movements are built through a running-balance builder rather than written by
 * hand, which makes it structurally impossible for the seed data to contain a
 * transfer that exceeds the source balance — the same invariant the server will
 * enforce in production (plan §8.6).
 */
const runningBalance = new Map(recoveryInflow);

function available(containerId: string) {
  return round1(runningBalance.get(containerId) ?? 0);
}

const MOVEMENT_LIST: Movement[] = [];
let movementSeq = 100;

function postMovement(params: {
  movementType: MovementType;
  dayOffset: number;
  hour: number;
  operator: string;
  location: string;
  /** Fraction of each source's available balance to move. */
  sources: { containerId: string; fraction?: number; quantity?: number }[];
  destinationId?: string;
  loss?: number;
  status?: string;
  notes?: string;
}): Movement {
  const sources: MovementLine[] = params.sources.map((s) => {
    const quantity =
      s.quantity ?? round1(available(s.containerId) * (s.fraction ?? 1));
    if (quantity > available(s.containerId) + 1e-9) {
      throw new Error(
        `Seed invariant violated: ${s.containerId} has ${available(s.containerId)}kg, tried to move ${quantity}kg`,
      );
    }
    runningBalance.set(
      s.containerId,
      round1(available(s.containerId) - quantity),
    );
    return { containerId: s.containerId, quantity };
  });

  const sourceTotal = round1(sources.reduce((a, s) => a + s.quantity, 0));
  const loss = params.loss ?? 0;
  const destinations: MovementLine[] = [];

  if (params.destinationId) {
    const quantity = round1(sourceTotal - loss);
    runningBalance.set(
      params.destinationId,
      round1(available(params.destinationId) + quantity),
    );
    destinations.push({ containerId: params.destinationId, quantity });
  }

  const movement: Movement = {
    id: `mov-${movementSeq}`,
    reference: `M-${String(movementSeq).padStart(4, "0")}`,
    movementType: params.movementType,
    occurredAt: isoAt(params.dayOffset, params.hour, 20),
    operator: params.operator,
    location: params.location,
    sources,
    destinations,
    loss,
    status: params.status ?? "Posted",
    notes: params.notes,
  };

  MOVEMENT_LIST.push(movement);
  movementSeq += 1;
  return movement;
}

const FACILITY = "Al Quoz Aggregation Facility";
const OPERATOR_A = "Yusuf Idris";
const OPERATOR_B = "Marwa Saleh";

/* --- Receipt discrepancies: measured net below declared (plan §8.5) ------- */
postMovement({
  movementType: "Receipt",
  dayOffset: 66,
  hour: 9,
  operator: OPERATOR_A,
  location: FACILITY,
  sources: [{ containerId: ctr("C-0083").id, quantity: 0.6 }],
  loss: 0.6,
  notes: "Measured net 0.6 kg below declared recovery total. Within investigation.",
});

postMovement({
  movementType: "Receipt",
  dayOffset: 101,
  hour: 10,
  operator: OPERATOR_B,
  location: FACILITY,
  sources: [{ containerId: ctr("C-0092").id, quantity: 4.8 }],
  loss: 4.8,
  notes: "Unexplained shortfall against declared recoveries. Valve seat suspected.",
});

/* --- Wave A consolidation into T-0004 ------------------------------------- */
postMovement({
  movementType: "Consolidation",
  dayOffset: 68,
  hour: 11,
  operator: OPERATOR_A,
  location: FACILITY,
  sources: [
    { containerId: ctr("C-0081").id },
    { containerId: ctr("C-0082").id },
    { containerId: ctr("C-0083").id },
    { containerId: ctr("C-0084").id },
  ],
  destinationId: ctr("T-0004").id,
  loss: 0.2,
  notes: "Four recovery cylinders consolidated. Handling loss recorded and approved.",
});

postMovement({
  movementType: "Consolidation",
  dayOffset: 70,
  hour: 13,
  operator: OPERATOR_A,
  location: FACILITY,
  sources: [
    { containerId: ctr("C-0085").id },
    { containerId: ctr("C-0086").id },
    { containerId: ctr("C-0087").id },
  ],
  destinationId: ctr("T-0004").id,
  loss: 0.1,
});

/* --- Wave B consolidation into T-0007 ------------------------------------- */
postMovement({
  movementType: "Consolidation",
  dayOffset: 104,
  hour: 10,
  operator: OPERATOR_B,
  location: FACILITY,
  sources: [
    { containerId: ctr("C-0089").id },
    { containerId: ctr("C-0090").id },
    { containerId: ctr("C-0091").id },
  ],
  destinationId: ctr("T-0007").id,
  loss: 0.2,
});

/* A partial transfer — C-0092 keeps a balance behind (plan §7.3) */
postMovement({
  movementType: "Transfer",
  dayOffset: 106,
  hour: 15,
  operator: OPERATOR_B,
  location: FACILITY,
  sources: [{ containerId: ctr("C-0092").id, fraction: 0.6 }],
  destinationId: ctr("T-0007").id,
  loss: 0.1,
  notes: "Partial transfer pending resolution of the C-0092 inventory exception.",
});

/* --- Transport loss on shipment SH-0004 ----------------------------------- */
const transportLoss = postMovement({
  movementType: "Relocation",
  dayOffset: 162,
  hour: 8,
  operator: "Nakheel Bulk Logistics",
  location: "In transit → ABC Refrigerant Destruction",
  sources: [{ containerId: ctr("T-0004").id, quantity: 1.6 }],
  loss: 1.6,
  notes: "Dispatch vs receipt variance recorded against shipment SH-0004.",
});

/* --- Destruction feed ------------------------------------------------------ */
const destructionFeed = postMovement({
  movementType: "Destruction feed",
  dayOffset: 164,
  hour: 9,
  operator: "ABC Refrigerant Destruction",
  location: "ABC Refrigerant Destruction",
  sources: [{ containerId: ctr("T-0004").id, fraction: 1 }],
  loss: 0,
  notes: "Full tank contents fed to plasma arc destruction batch D-001.",
});

export const MOVEMENTS = MOVEMENT_LIST;
export const movementById = new Map(MOVEMENTS.map((m) => [m.id, m]));

const FEED_QUANTITY = destructionFeed.sources[0].quantity;
const SHIPMENT_LOSS = transportLoss.sources[0].quantity;

/* ========================================================================== */
/* DERIVED BALANCES — the single accounting authority                          */
/* ========================================================================== */

export type LedgerLine = {
  id: string;
  occurredAt: string;
  direction: "in" | "out";
  quantity: number;
  label: string;
  reference: string;
  href?: string;
  meta: string;
};

/** Full ledger for one container, chronologically. Balances derive from this. */
export function containerLedger(containerId: string): LedgerLine[] {
  const lines: LedgerLine[] = [];

  for (const r of RECOVERIES) {
    if (r.containerId !== containerId) continue;
    if (r.status === "Draft" || r.status === "Voided") continue;
    lines.push({
      id: r.id,
      occurredAt: r.recoveredAt,
      direction: "in",
      quantity: r.quantity,
      label: "Recovery input",
      reference: r.reference,
      href: `/dashboard/recoveries/${r.reference}`,
      meta: `${technicianName(r.technicianId)} · ${r.refrigerant}`,
    });
  }

  for (const m of MOVEMENTS) {
    for (const s of m.sources) {
      if (s.containerId !== containerId) continue;
      const isLossOnly = m.destinations.length === 0;
      lines.push({
        id: `${m.id}-out-${s.containerId}`,
        occurredAt: m.occurredAt,
        direction: "out",
        quantity: s.quantity,
        label: isLossOnly ? `${m.movementType} — recorded loss` : m.movementType,
        reference: m.reference,
        href: `/dashboard/movements/${m.reference}`,
        meta: m.destinations.length
          ? `→ ${containerById.get(m.destinations[0].containerId)?.code ?? "—"}`
          : m.operator,
      });
    }
    for (const d of m.destinations) {
      if (d.containerId !== containerId) continue;
      lines.push({
        id: `${m.id}-in-${d.containerId}`,
        occurredAt: m.occurredAt,
        direction: "in",
        quantity: d.quantity,
        label: m.movementType,
        reference: m.reference,
        href: `/dashboard/movements/${m.reference}`,
        meta: `← ${m.sources
          .map((s) => containerById.get(s.containerId)?.code)
          .filter(Boolean)
          .join(", ")}`,
      });
    }
  }

  return lines.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

/** Never a stored field. Always the sum of the ledger (plan §7.1). */
export function containerBalance(containerId: string): number {
  return round1(
    containerLedger(containerId).reduce(
      (acc, line) => acc + (line.direction === "in" ? line.quantity : -line.quantity),
      0,
    ),
  );
}

/** Composition of a container's contents, apportioned by contributing recovery. */
export function containerComposition(
  containerId: string,
): { code: RefrigerantCode; quantity: number }[] {
  const totals = new Map<RefrigerantCode, number>();

  function walk(id: string, scale: number, depth: number) {
    if (depth > 8) return;
    for (const r of RECOVERIES) {
      if (r.containerId !== id) continue;
      if (r.status === "Draft" || r.status === "Voided") continue;
      totals.set(
        r.refrigerant,
        (totals.get(r.refrigerant) ?? 0) + r.quantity * scale,
      );
    }
    for (const m of MOVEMENTS) {
      for (const d of m.destinations) {
        if (d.containerId !== id) continue;
        const sourceTotal = m.sources.reduce((a, s) => a + s.quantity, 0);
        if (sourceTotal <= 0) continue;
        for (const s of m.sources) {
          walk(s.containerId, scale * (s.quantity / sourceTotal), depth + 1);
        }
      }
    }
  }

  walk(containerId, 1, 0);

  const balance = containerBalance(containerId);
  const gross = [...totals.values()].reduce((a, b) => a + b, 0);
  if (gross <= 0) return [];

  return [...totals.entries()]
    .map(([code, quantity]) => ({
      code,
      quantity: round1((quantity / gross) * Math.max(balance, 0)),
    }))
    .filter((c) => c.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity);
}

export const technicianName = (id: string) =>
  TECHNICIANS.find((t) => t.id === id)?.name ?? "—";
export const siteName = (id: string) =>
  COLLECTION_POINTS.find((c) => c.id === id)?.name ?? "—";
export const equipmentById = new Map(EQUIPMENT.map((e) => [e.id, e]));

/* ========================================================================== */
/* SAMPLING & LABORATORY                                                      */
/* ========================================================================== */

export const SAMPLES: Sample[] = [
  {
    id: "smp-18",
    reference: "S-0018",
    containerId: ctr("T-0004").id,
    collectedAt: isoAt(158, 10, 15),
    collectedBy: "Marwa Saleh",
    laboratoryId: "org-5",
    method: "ASHRAE 700 liquid draw",
    sealReference: "SEAL-77214",
    status: "Analysed",
    analysis: {
      reportNumber: "SGS-88212",
      analysedAt: isoAt(160, 14, 30),
      method: "GC-MS / ASHRAE 700-2023",
      accredited: true,
      components: [
        { species: "R134a", concentration: 61.4, gwp: 1430 },
        { species: "R410A", concentration: 24.8, gwp: 2088 },
        { species: "R22", concentration: 11.3, gwp: 1810 },
        { species: "R32", concentration: 2.5, gwp: 675 },
      ],
      effectiveGwp: 1618,
      moisturePpm: 34,
      residuePercent: 0.6,
      eligibleMassPercent: 97.9,
    },
  },
  {
    id: "smp-19",
    reference: "S-0019",
    containerId: ctr("T-0007").id,
    collectedAt: isoAt(163, 9, 40),
    collectedBy: "Marwa Saleh",
    laboratoryId: "org-5",
    method: "ASHRAE 700 liquid draw",
    sealReference: "SEAL-77219",
    status: "At Lab",
  },
  {
    id: "smp-20",
    reference: "S-0020",
    containerId: ctr("C-0092").id,
    collectedAt: isoAt(165, 11, 5),
    collectedBy: "Yusuf Idris",
    method: "ASHRAE 700 liquid draw",
    sealReference: "SEAL-77223",
    status: "Collected",
  },
];

export const sampleByRef = new Map(SAMPLES.map((s) => [s.reference, s]));

/* ========================================================================== */
/* SHIPMENT & DESTRUCTION                                                     */
/* ========================================================================== */

export const DESTRUCTION_FACILITIES: DestructionFacility[] = [
  {
    id: "dfac-1",
    name: "ABC Refrigerant Destruction",
    organisationId: "org-7",
    address: "Plot 42, Industrial City of Abu Dhabi",
    country: "United Arab Emirates",
    permitReference: "EAD-HW-2024-0881",
    permitExpiry: "2027-06-30",
    technology: "Plasma arc",
    dre: 99.99,
    validationStatus: "Approved",
    validatedAt: "2026-01-22",
  },
];

const DISPATCH_NET = round1(FEED_QUANTITY + SHIPMENT_LOSS);

export const SHIPMENTS: Shipment[] = [
  {
    id: "shp-4",
    reference: "SH-0004",
    originFacility: FACILITY,
    destinationFacilityId: "dfac-1",
    transporter: "Nakheel Bulk Logistics",
    vehicleReference: "DXB-4471",
    transportDocument: "TD-2026-0331",
    dispatchedAt: isoAt(162, 7, 30),
    receivedAt: isoAt(163, 16, 10),
    status: "Received",
    lines: [
      {
        containerId: ctr("T-0004").id,
        dispatchNet: DISPATCH_NET,
        receivedNet: FEED_QUANTITY,
      },
    ],
  },
  {
    id: "shp-5",
    reference: "SH-0005",
    originFacility: FACILITY,
    destinationFacilityId: "dfac-1",
    transporter: "Nakheel Bulk Logistics",
    vehicleReference: "DXB-4477",
    transportDocument: "TD-2026-0346",
    dispatchedAt: isoAt(166, 7, 15),
    status: "In Transit",
    lines: [
      { containerId: ctr("T-0007").id, dispatchNet: containerBalance(ctr("T-0007").id) },
    ],
  },
];

export const shipmentByRef = new Map(SHIPMENTS.map((s) => [s.reference, s]));

const ELIGIBLE_PERCENT = 97.9;
const ELIGIBLE = round1((FEED_QUANTITY * ELIGIBLE_PERCENT) / 100);
const DESTROYED = round1(ELIGIBLE * 0.9999);

export const DESTRUCTIONS: Destruction[] = [
  {
    id: "dst-1",
    reference: "D-001",
    facilityId: "dfac-1",
    destroyedAt: isoAt(164, 13, 0),
    batchReference: "BATCH-2026-11",
    shipmentId: "shp-4",
    feedQuantity: FEED_QUANTITY,
    eligibleQuantity: ELIGIBLE,
    destroyedQuantity: DESTROYED,
    residualQuantity: round1(FEED_QUANTITY - DESTROYED),
    destructionEfficiency: 99.99,
    certificateReference: "CERT-8821",
    status: "Locked",
    approvedBy: "Layla Hassan",
    lockedAt: isoAt(166, 10, 20),
  },
  {
    id: "dst-2",
    reference: "D-002",
    facilityId: "dfac-1",
    destroyedAt: isoAt(167, 11, 30),
    batchReference: "BATCH-2026-12",
    shipmentId: "shp-5",
    feedQuantity: 0,
    eligibleQuantity: 0,
    destroyedQuantity: 0,
    residualQuantity: 0,
    destructionEfficiency: 99.99,
    status: "Awaiting Certificate",
  },
];

export const destructionByRef = new Map(DESTRUCTIONS.map((d) => [d.reference, d]));

/* ========================================================================== */
/* EXCEPTIONS                                                                 */
/* ========================================================================== */

export const EXCEPTIONS: ExceptionRecord[] = [
  {
    id: "exc-1",
    reference: "EX-00192",
    exceptionType: "Transport discrepancy",
    severity: "High",
    entityType: "Shipment",
    entityId: "SH-0004",
    entityLabel: "Shipment SH-0004",
    description:
      "Dispatch weight and destination receipt weight differ by more than the configured transport tolerance.",
    detail: [
      { label: "Dispatched", value: `${DISPATCH_NET.toFixed(1)} kg` },
      { label: "Received", value: `${FEED_QUANTITY.toFixed(1)} kg` },
      { label: "Difference", value: `−${SHIPMENT_LOSS.toFixed(1)} kg` },
      { label: "Tolerance", value: `${PROJECT.tolerances.shipmentPercent}%` },
    ],
    detectedAt: isoAt(163, 16, 22),
    assignedTo: "Layla Hassan",
    status: "Under Review",
  },
  {
    id: "exc-2",
    reference: "EX-00193",
    exceptionType: "Unexplained inventory loss",
    severity: "High",
    entityType: "Container",
    entityId: "C-0092",
    entityLabel: "Container C-0092",
    description:
      "Measured net contents at facility receipt fell 4.8 kg below the sum of accepted recovery events into this cylinder.",
    detail: [
      { label: "Declared", value: `${(recoveryInflow.get(ctr("C-0092").id) ?? 0).toFixed(1)} kg` },
      { label: "Measured", value: `${((recoveryInflow.get(ctr("C-0092").id) ?? 0) - 4.8).toFixed(1)} kg` },
      { label: "Difference", value: "−4.8 kg" },
      { label: "Tolerance", value: `${PROJECT.tolerances.receiptKg} kg` },
    ],
    detectedAt: isoAt(101, 10, 40),
    assignedTo: "Yusuf Idris",
    status: "Open",
  },
  {
    id: "exc-3",
    reference: "EX-00194",
    exceptionType: "Missing mandatory evidence",
    severity: "Medium",
    entityType: "Recovery",
    entityId: "R-0219",
    entityLabel: "Recovery R-0219",
    description: "Equipment nameplate photograph is required by project configuration and has not been captured.",
    detectedAt: isoAt(48, 12, 10),
    assignedTo: "Ahmed Khan",
    status: "Open",
  },
  {
    id: "exc-4",
    reference: "EX-00195",
    exceptionType: "Laboratory analysis pending",
    severity: "Medium",
    entityType: "Sample",
    entityId: "S-0019",
    entityLabel: "Sample S-0019",
    description:
      "Tank T-0007 has been dispatched while its composition analysis is still outstanding at the laboratory.",
    detectedAt: isoAt(166, 8, 5),
    assignedTo: "Marwa Saleh",
    status: "Open",
  },
  {
    id: "exc-5",
    reference: "EX-00196",
    exceptionType: "Destruction certificate outstanding",
    severity: "High",
    entityType: "Destruction",
    entityId: "D-002",
    entityLabel: "Destruction D-002",
    description:
      "Destruction batch cannot be approved or locked until the facility certificate is uploaded.",
    detectedAt: isoAt(167, 12, 0),
    assignedTo: "Layla Hassan",
    status: "Open",
  },
  {
    id: "exc-6",
    reference: "EX-00197",
    exceptionType: "Missing mandatory evidence",
    severity: "Medium",
    entityType: "Recovery",
    entityId: "R-0231",
    entityLabel: "Recovery R-0231",
    description: "Technician attestation was signed but the equipment photograph is absent.",
    detectedAt: isoAt(90, 15, 30),
    assignedTo: "Rajesh Kumar",
    status: "Under Review",
  },
  {
    id: "exc-7",
    reference: "EX-00198",
    exceptionType: "Receipt discrepancy",
    severity: "Low",
    entityType: "Container",
    entityId: "C-0083",
    entityLabel: "Container C-0083",
    description: "Receipt weight 0.6 kg below declared. Within investigation threshold but above informational tolerance.",
    detectedAt: isoAt(66, 9, 25),
    assignedTo: "Yusuf Idris",
    status: "Resolved",
    resolution: "Accepted with justification — scale calibration drift confirmed against certificate SC-2026-04.",
    resolvedAt: isoAt(72, 11, 0),
  },
  {
    id: "exc-8",
    reference: "EX-00199",
    exceptionType: "Technician licence expiring",
    severity: "Low",
    entityType: "Technician",
    entityId: "TEC-0044",
    entityLabel: "Rajesh Kumar",
    description: "Certification expires within 60 days. New recovery submissions will be blocked after expiry.",
    detectedAt: isoAt(160, 6, 0),
    assignedTo: "Layla Hassan",
    status: "Open",
  },
  {
    id: "exc-9",
    reference: "EX-00200",
    exceptionType: "Suspended technician",
    severity: "Low",
    entityType: "Technician",
    entityId: "TEC-0045",
    entityLabel: "Omar Haddad",
    description: "Technician is suspended and cannot submit new recovery events.",
    detectedAt: isoAt(150, 9, 0),
    assignedTo: "Layla Hassan",
    status: "Resolved",
    resolution: "Confirmed — access withdrawn pending recertification.",
    resolvedAt: isoAt(151, 10, 0),
  },
];

export const exceptionByRef = new Map(EXCEPTIONS.map((e) => [e.reference, e]));
export const OPEN_EXCEPTIONS = EXCEPTIONS.filter((e) => e.status !== "Resolved");

/* ========================================================================== */
/* EVIDENCE                                                                   */
/* ========================================================================== */

export const EVIDENCE: Evidence[] = (() => {
  const out: Evidence[] = [];
  let n = 1;

  for (const r of RECOVERIES) {
    if (r.status === "Draft") continue;
    const kinds: Evidence["kind"][] = ["Equipment photo", "Nameplate photo", "GPS record"];
    if (r.attestationSignedAt) kinds.push("Technician attestation");

    for (const kind of kinds) {
      // The two flagged recoveries are missing exactly the item their
      // exception describes — the dataset and the exception queue agree.
      if (r.reference === "R-0219" && kind === "Nameplate photo") continue;
      if (r.reference === "R-0231" && kind === "Equipment photo") continue;
      out.push({
        id: `ev-${n}`,
        entityId: r.reference,
        kind,
        filename: `${r.reference}-${kind.toLowerCase().replace(/[^a-z]+/g, "-")}.${kind.includes("photo") ? "jpg" : "json"}`,
        mimeType: kind.includes("photo") ? "image/jpeg" : "application/json",
        sizeBytes: 180_000 + ((n * 7331) % 2_400_000),
        uploadedBy: technicianName(r.technicianId),
        uploadedAt: r.recoveredAt,
        checksum: checksumFor(n),
      });
      n += 1;
    }
  }

  out.push(
    {
      id: "ev-lab-1",
      entityId: "S-0018",
      kind: "Lab report",
      filename: "SGS-88212-composition-report.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1_284_400,
      uploadedBy: "SGS Abu Dhabi",
      uploadedAt: isoAt(160, 15, 10),
      checksum: checksumFor(9001),
    },
    {
      id: "ev-cert-1",
      entityId: "D-001",
      kind: "Destruction certificate",
      filename: "CERT-8821-destruction-certificate.pdf",
      mimeType: "application/pdf",
      sizeBytes: 642_100,
      uploadedBy: "ABC Refrigerant Destruction",
      uploadedAt: isoAt(165, 9, 45),
      checksum: checksumFor(9002),
    },
    {
      id: "ev-td-1",
      entityId: "SH-0004",
      kind: "Transport document",
      filename: "TD-2026-0331-consignment-note.pdf",
      mimeType: "application/pdf",
      sizeBytes: 318_900,
      uploadedBy: "Nakheel Bulk Logistics",
      uploadedAt: isoAt(162, 8, 0),
      checksum: checksumFor(9003),
    },
    {
      id: "ev-permit-1",
      entityId: "dfac-1",
      kind: "Facility permit",
      filename: "EAD-HW-2024-0881-permit.pdf",
      mimeType: "application/pdf",
      sizeBytes: 902_300,
      uploadedBy: "Layla Hassan",
      uploadedAt: "2026-01-22T10:00:00+04:00",
      checksum: checksumFor(9004),
    },
  );

  return out;
})();

function checksumFor(n: number) {
  const rand = mulberry32(n * 977);
  return Array.from({ length: 16 }, () =>
    Math.floor(rand() * 16).toString(16),
  ).join("");
}

export function evidenceFor(entityRef: string) {
  return EVIDENCE.filter((e) => e.entityId === entityRef);
}

/* ========================================================================== */
/* AUDIT TRAIL                                                                */
/* ========================================================================== */

export const AUDIT_EVENTS: AuditEvent[] = [
  { id: "aud-1", occurredAt: isoAt(167, 12, 4), actor: "Layla Hassan", action: "destruction.create", entityType: "Destruction", entityId: "D-002", newValue: "Awaiting Certificate", ipAddress: "94.200.18.44" },
  { id: "aud-2", occurredAt: isoAt(166, 10, 20), actor: "Layla Hassan", action: "destruction.lock", entityType: "Destruction", entityId: "D-001", previousValue: "Approved", newValue: "Locked", reason: "Certificate verified against facility register", ipAddress: "94.200.18.44" },
  { id: "aud-3", occurredAt: isoAt(166, 7, 18), actor: "Yusuf Idris", action: "shipment.dispatch", entityType: "Shipment", entityId: "SH-0005", newValue: "In Transit", ipAddress: "94.200.18.51" },
  { id: "aud-4", occurredAt: isoAt(165, 9, 45), actor: "ABC Refrigerant Destruction", action: "evidence.upload", entityType: "Destruction", entityId: "D-001", newValue: "CERT-8821-destruction-certificate.pdf", ipAddress: "185.93.44.10" },
  { id: "aud-5", occurredAt: isoAt(164, 13, 6), actor: "ABC Refrigerant Destruction", action: "movement.post", entityType: "Movement", entityId: "M-0107", newValue: `Destruction feed ${FEED_QUANTITY.toFixed(1)} kg`, ipAddress: "185.93.44.10" },
  { id: "aud-6", occurredAt: isoAt(163, 16, 22), actor: "System", action: "exception.raise", entityType: "Shipment", entityId: "SH-0004", newValue: "EX-00192 · High", reason: "Transport variance exceeds configured tolerance", ipAddress: "—" },
  { id: "aud-7", occurredAt: isoAt(163, 16, 10), actor: "ABC Refrigerant Destruction", action: "shipment.receive", entityType: "Shipment", entityId: "SH-0004", previousValue: "In Transit", newValue: "Received", ipAddress: "185.93.44.10" },
  { id: "aud-8", occurredAt: isoAt(160, 15, 10), actor: "SGS Abu Dhabi", action: "analysis.submit", entityType: "Sample", entityId: "S-0018", newValue: "Analysed · effective GWP 1618", ipAddress: "217.164.9.2" },
  { id: "aud-9", occurredAt: isoAt(106, 15, 25), actor: "Marwa Saleh", action: "movement.post", entityType: "Movement", entityId: "M-0105", newValue: "Partial transfer C-0092 → T-0007", ipAddress: "94.200.18.51" },
  { id: "aud-10", occurredAt: isoAt(101, 10, 40), actor: "System", action: "exception.raise", entityType: "Container", entityId: "C-0092", newValue: "EX-00193 · High", reason: "Receipt shortfall 4.8 kg exceeds 0.5 kg tolerance", ipAddress: "—" },
  { id: "aud-11", occurredAt: isoAt(72, 11, 0), actor: "Yusuf Idris", action: "exception.resolve", entityType: "Exception", entityId: "EX-00198", previousValue: "Under Review", newValue: "Resolved", reason: "Accepted with justification — scale calibration drift", ipAddress: "94.200.18.51" },
  { id: "aud-12", occurredAt: isoAt(68, 11, 26), actor: "Yusuf Idris", action: "movement.post", entityType: "Movement", entityId: "M-0102", newValue: "Consolidation of 4 cylinders → T-0004", ipAddress: "94.200.18.51" },
  { id: "aud-13", occurredAt: isoAt(48, 12, 10), actor: "System", action: "exception.raise", entityType: "Recovery", entityId: "R-0219", newValue: "EX-00194 · Medium", reason: "Mandatory nameplate photograph absent", ipAddress: "—" },
  { id: "aud-14", occurredAt: isoAt(14, 9, 12), actor: "Layla Hassan", action: "period.open", entityType: "Reporting period", entityId: "rp-1", newValue: "Open", ipAddress: "94.200.18.44" },
  { id: "aud-15", occurredAt: "2026-03-14T09:20:00+04:00", actor: "Layla Hassan", action: "period.lock", entityType: "Reporting period", entityId: "rp-0", previousValue: "Under Review", newValue: "Locked", reason: "Verification package submitted to Vantage Assurance", ipAddress: "94.200.18.44" },
];

/* ========================================================================== */
/* PORTFOLIO-LEVEL DERIVATIONS                                                */
/* ========================================================================== */

const acceptedRecoveries = RECOVERIES.filter(
  (r) => r.status !== "Draft" && r.status !== "Voided",
);

export const TOTAL_RECOVERED = round1(
  acceptedRecoveries.reduce((a, r) => a + r.quantity, 0),
);

/** Sum of every container currently holding material. */
export const TOTAL_IN_INVENTORY = round1(
  CONTAINERS.filter((c) => c.id !== ctr("T-0004").id).reduce(
    (a, c) => a + Math.max(containerBalance(c.id), 0),
    0,
  ),
);

export const TOTAL_IN_TRANSIT = round1(
  SHIPMENTS.filter((s) => s.status === "In Transit").reduce(
    (a, s) => a + s.lines.reduce((b, l) => b + l.dispatchNet, 0),
    0,
  ),
);

export const TOTAL_DESTROYED = round1(
  DESTRUCTIONS.reduce((a, d) => a + d.destroyedQuantity, 0),
);

/** Every kilogram the ledger has written off rather than accounted for. */
export const TOTAL_RECORDED_LOSS = round1(
  MOVEMENTS.reduce((a, m) => a + m.loss, 0),
);

export const TOTAL_UNRECONCILED = round1(
  MOVEMENTS.filter((m) => m.destinations.length === 0).reduce(
    (a, m) => a + m.loss,
    0,
  ),
);

/**
 * The material-flow chain on the dashboard (UI/UX spec §4.3). Each stage is
 * computed from the ledger — no stage is a literal.
 */
export type FlowStage = {
  label: string;
  quantity: number;
  delta?: number;
  detail: string;
};

export const materialFlow = (): FlowStage[] => {
  const recovered = TOTAL_RECOVERED;

  const receiptLoss = round1(
    MOVEMENTS.filter((m) => m.movementType === "Receipt").reduce(
      (a, m) => a + m.loss,
      0,
    ),
  );
  const collected = round1(recovered - receiptLoss);

  const aggregated = round1(
    MOVEMENTS.filter(
      (m) => m.movementType === "Consolidation" || m.movementType === "Transfer",
    ).reduce((a, m) => a + m.destinations.reduce((b, d) => b + d.quantity, 0), 0),
  );

  const shipped = round1(
    SHIPMENTS.reduce(
      (a, s) => a + s.lines.reduce((b, l) => b + l.dispatchNet, 0),
      0,
    ),
  );

  const received = round1(
    SHIPMENTS.reduce(
      (a, s) => a + s.lines.reduce((b, l) => b + (l.receivedNet ?? 0), 0),
      0,
    ),
  );

  return [
    {
      label: "Recovered",
      quantity: recovered,
      detail: `${acceptedRecoveries.length} recovery events posted to the ledger`,
    },
    { label: "Collected", quantity: collected, delta: -receiptLoss, detail: "Facility-weighed receipt" },
    { label: "Aggregated", quantity: aggregated, detail: "Consolidated into aggregation tanks" },
    { label: "Shipped", quantity: shipped, detail: `${SHIPMENTS.length} dispatches` },
    { label: "Received", quantity: received, delta: -SHIPMENT_LOSS, detail: "Destruction facility intake" },
    { label: "Destroyed", quantity: TOTAL_DESTROYED, detail: "Certificate on file for D-001" },
  ];
};

/* ========================================================================== */
/* VERIFICATION READINESS                                                     */
/* ========================================================================== */

export type ReadinessCheck = {
  label: string;
  detail: string;
  state: "pass" | "fail";
  blocking: boolean;
  href: string;
};

export function readinessChecks(): ReadinessCheck[] {
  const incomplete = RECOVERIES.filter((r) => r.status !== "Accepted").length;
  const missingEvidenceCount = EXCEPTIONS.filter(
    (e) => e.exceptionType === "Missing mandatory evidence" && e.status !== "Resolved",
  ).length;
  const openMaterial = EXCEPTIONS.filter(
    (e) => e.severity === "High" && e.status !== "Resolved",
  ).length;
  const missingCerts = DESTRUCTIONS.filter((d) => !d.certificateReference).length;
  const pendingLab = SAMPLES.filter((s) => s.status !== "Analysed").length;

  return [
    {
      label: "Recovery completeness",
      detail: `${RECOVERIES.length - incomplete} of ${RECOVERIES.length} recoveries accepted`,
      state: incomplete === 0 ? "pass" : "fail",
      blocking: false,
      href: "/dashboard/recoveries",
    },
    {
      label: "Mandatory evidence",
      detail:
        missingEvidenceCount === 0
          ? "All required evidence captured"
          : `${missingEvidenceCount} records missing required evidence`,
      state: missingEvidenceCount === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/evidence",
    },
    {
      label: "Chain of custody",
      detail: "All material movements traceable to source recoveries",
      state: "pass",
      blocking: true,
      href: "/dashboard/chain-of-custody",
    },
    {
      label: "Mass balance",
      detail:
        openMaterial === 0
          ? "All movements reconcile within tolerance"
          : `${openMaterial} unresolved material discrepancies`,
      state: openMaterial === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/mass-balance",
    },
    {
      label: "Laboratory analysis",
      detail:
        pendingLab === 0
          ? "All sampled batches analysed"
          : `${pendingLab} samples awaiting accepted analysis`,
      state: pendingLab === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/samples",
    },
    {
      label: "Destruction certificates",
      detail:
        missingCerts === 0
          ? "All destruction batches certified"
          : `${missingCerts} destruction batch outstanding`,
      state: missingCerts === 0 ? "pass" : "fail",
      blocking: true,
      href: "/dashboard/destruction",
    },
    {
      label: "Destruction facility validity",
      detail: "Permit EAD-HW-2024-0881 valid to 30 Jun 2027",
      state: "pass",
      blocking: true,
      href: "/dashboard/destruction",
    },
    {
      label: "Audit integrity",
      detail: "No unauthorised changes detected in period",
      state: "pass",
      blocking: false,
      href: "/dashboard/audit",
    },
  ];
}

export function readinessScore() {
  const checks = readinessChecks();
  const passed = checks.filter((c) => c.state === "pass").length;
  return {
    checks,
    passed,
    total: checks.length,
    percent: Math.round((passed / checks.length) * 100),
    blockers: checks.filter((c) => c.state === "fail" && c.blocking).length,
  };
}

/* ========================================================================== */
/* LINEAGE GRAPH                                                              */
/* ========================================================================== */

export type LineageNode = {
  id: string;
  kind: "recovery" | "container" | "shipment" | "destruction";
  label: string;
  sublabel: string;
  quantity: number;
  href?: string;
};

export type LineageEdge = {
  id: string;
  source: string;
  target: string;
  quantity: number;
};

/**
 * Backward trace: given a container (or a destruction's feed container), walk
 * the movement ledger upstream to every contributing recovery event.
 * This is the query a verifier actually runs (plan §7.2).
 */
export function lineageFor(containerId: string): {
  nodes: LineageNode[];
  edges: LineageEdge[];
} {
  const nodes = new Map<string, LineageNode>();
  const edges: LineageEdge[] = [];
  const seen = new Set<string>();

  function addContainer(id: string) {
    const container = containerById.get(id);
    if (!container) return;
    nodes.set(id, {
      id,
      kind: "container",
      label: container.code,
      sublabel: container.containerType,
      quantity: containerBalance(id),
      href: `/dashboard/containers/${container.code}`,
    });
  }

  function walkUpstream(id: string, depth: number) {
    if (seen.has(id) || depth > 8) return;
    seen.add(id);
    addContainer(id);

    for (const r of RECOVERIES) {
      if (r.containerId !== id) continue;
      if (r.status === "Draft" || r.status === "Voided") continue;
      nodes.set(r.id, {
        id: r.id,
        kind: "recovery",
        label: r.reference,
        sublabel: `${r.refrigerant} · ${technicianName(r.technicianId)}`,
        quantity: r.quantity,
        href: `/dashboard/recoveries/${r.reference}`,
      });
      edges.push({
        id: `${r.id}->${id}`,
        source: r.id,
        target: id,
        quantity: r.quantity,
      });
    }

    for (const m of MOVEMENTS) {
      const feedsThis = m.destinations.some((d) => d.containerId === id);
      if (!feedsThis) continue;
      for (const s of m.sources) {
        edges.push({
          id: `${m.id}:${s.containerId}->${id}`,
          source: s.containerId,
          target: id,
          quantity: s.quantity,
        });
        walkUpstream(s.containerId, depth + 1);
      }
    }
  }

  walkUpstream(containerId, 0);

  // Forward edge into destruction, where this container was fed to a batch.
  for (const d of DESTRUCTIONS) {
    const shipment = SHIPMENTS.find((s) => s.id === d.shipmentId);
    if (!shipment) continue;
    const line = shipment.lines.find((l) => l.containerId === containerId);
    if (!line || d.destroyedQuantity <= 0) continue;

    nodes.set(d.id, {
      id: d.id,
      kind: "destruction",
      label: d.reference,
      sublabel: `${d.batchReference} · ${d.status}`,
      quantity: d.destroyedQuantity,
      href: `/dashboard/destruction/${d.reference}`,
    });
    edges.push({
      id: `${containerId}->${d.id}`,
      source: containerId,
      target: d.id,
      quantity: d.destroyedQuantity,
    });
  }

  return { nodes: [...nodes.values()], edges };
}

/** Which container feeds a destruction batch — the verifier's entry point. */
export function destructionFeedContainer(destructionRef: string): string | null {
  const destruction = destructionByRef.get(destructionRef);
  if (!destruction) return null;
  const shipment = SHIPMENTS.find((s) => s.id === destruction.shipmentId);
  return shipment?.lines[0]?.containerId ?? null;
}

/** Recoveries that ultimately contributed to a destruction batch. */
export function contributingRecoveries(destructionRef: string): Recovery[] {
  const feed = destructionFeedContainer(destructionRef);
  if (!feed) return [];
  const { nodes } = lineageFor(feed);
  return nodes
    .filter((n) => n.kind === "recovery")
    .map((n) => recoveryById.get(n.id))
    .filter((r): r is Recovery => Boolean(r))
    .sort((a, b) => a.reference.localeCompare(b.reference));
}
