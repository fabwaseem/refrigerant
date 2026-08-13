import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "./index";
import {
  collectionPoint,
  container,
  equipment,
  organisation,
  project,
  projectConfig,
  projectMember,
  refrigerant,
  reportingPeriod,
  technician,
  user as userTable,
} from "./schema";
import { auth } from "@/lib/auth/auth";

/**
 * Phase 1 seed.
 *
 * Covers what Phase 1 owns: organisations, users and roles, the project, its
 * configuration and reporting periods, and master data (refrigerants, sites,
 * equipment, containers).
 *
 * It deliberately does NOT create recoveries or ledger movements. Those belong to
 * Phases 2 and 3, and seeding them now would mean writing rows that bypass the posting
 * rules those phases exist to enforce — which is exactly how a ledger ends up with data
 * its own validation would have rejected.
 *
 * Idempotent: re-running updates rather than duplicating.
 */

const PASSWORD = "CryolithPilot2026!";

const ORGS = [
  { key: "proponent", legalName: "Meridian Climate Holdings", organisationType: "proponent" },
  { key: "gulf", legalName: "Gulf Cooling Services", organisationType: "collection_partner" },
  { key: "emirates", legalName: "Emirates Refrigeration Partners", organisationType: "collection_partner" },
  { key: "alquoz", legalName: "Al Quoz Aggregation Facility", organisationType: "aggregation_facility" },
  { key: "sgs", legalName: "SGS Abu Dhabi", organisationType: "laboratory" },
  { key: "nakheel", legalName: "Nakheel Bulk Logistics", organisationType: "transporter" },
  { key: "abc", legalName: "ABC Refrigerant Destruction", organisationType: "destruction_facility" },
  { key: "vantage", legalName: "Vantage Assurance", organisationType: "verifier" },
] as const;

const USERS = [
  { email: "admin@meridian.ae", name: "System Administrator", org: "proponent", role: "admin" },
  { email: "layla.hassan@meridian.ae", name: "Layla Hassan", org: "proponent", role: "project_manager" },
  { email: "ahmed.khan@gulfcooling.ae", name: "Ahmed Khan", org: "gulf", role: "technician" },
  { email: "bilal.rahman@gulfcooling.ae", name: "Bilal Rahman", org: "gulf", role: "technician" },
  { email: "yusuf.idris@alquoz.ae", name: "Yusuf Idris", org: "alquoz", role: "facility_operator" },
  { email: "marwa.saleh@alquoz.ae", name: "Marwa Saleh", org: "alquoz", role: "facility_operator" },
  { email: "lab@sgs.ae", name: "SGS Laboratory", org: "sgs", role: "laboratory" },
  { email: "ops@abcdestruction.ae", name: "ABC Destruction Ops", org: "abc", role: "destruction_facility" },
  { email: "auditor@vantage.co.uk", name: "Vantage Verifier", org: "vantage", role: "verifier" },
] as const;

const REFRIGERANTS = [
  { code: "R134a", name: "Tetrafluoroethane", category: "hfc", gwp: "1430" },
  { code: "R22", name: "Chlorodifluoromethane", category: "hcfc", gwp: "1810" },
  { code: "R410A", name: "R-410A blend", category: "blend", gwp: "2088" },
  { code: "R32", name: "Difluoromethane", category: "hfc", gwp: "675" },
  { code: "R404A", name: "R-404A blend", category: "blend", gwp: "3922" },
] as const;

const SITES = [
  ["Dubai Mall HVAC Facility", "SITE-0081", "Financial Centre Rd, Downtown Dubai", "25.197200", "55.274400", "Commercial retail"],
  ["Sharjah Industrial Park", "SITE-0082", "Industrial Area 12, Sharjah", "25.321200", "55.410900", "Industrial"],
  ["Abu Dhabi Corniche Tower", "SITE-0083", "Corniche Rd West, Abu Dhabi", "24.476400", "54.337900", "Commercial office"],
  ["Al Quoz Cold Store", "SITE-0084", "Al Quoz Industrial 3, Dubai", "25.134100", "55.230600", "Cold chain"],
  ["Jebel Ali Logistics Hub", "SITE-0085", "JAFZA South, Jebel Ali", "24.985700", "55.027100", "Warehouse"],
] as const;

const EQUIPMENT_SEED: [string, string, string, string, number, number][] = [
  ["Centrifugal chiller", "Daikin", "WMC-C150", "R134a", 182, 0],
  ["Centrifugal chiller", "Carrier", "19XR-420", "R134a", 164, 0],
  ["VRF outdoor unit", "Daikin", "RXYQ-16T", "R410A", 62, 0],
  ["Ducted split", "Daikin", "FDMF-60", "R410A", 4.2, 0],
  ["Split AC", "Daikin", "FTKF-35", "R32", 1.5, 0],
  ["Screw chiller", "Trane", "RTAC-300", "R134a", 148, 1],
  ["Package unit", "York", "YCAL-0080", "R22", 8.5, 1],
  ["Package unit", "York", "YCAL-0100", "R22", 11.2, 1],
  ["Split AC", "LG", "S4-Q18", "R410A", 1.8, 1],
  ["Cold room condensing", "Bitzer", "LH-84", "R404A", 24, 1],
  ["Air handling unit", "Carrier", "39CQ-14", "R410A", 6.4, 2],
  ["VRF outdoor unit", "Mitsubishi", "PUHY-P350", "R410A", 48, 2],
  ["Split AC", "Mitsubishi", "MSZ-AP25", "R32", 1.2, 2],
  ["Ducted split", "Carrier", "42QCX-045", "R410A", 3.9, 2],
  ["Cold room condensing", "Bitzer", "LH-114", "R404A", 32, 3],
  ["Cold room condensing", "Copeland", "ZB-58", "R404A", 18.5, 3],
  ["Blast freezer", "Bitzer", "BF-220", "R404A", 41, 3],
  ["Screw chiller", "Trane", "RTAA-200", "R22", 96, 3],
  ["Package unit", "York", "YCAL-0060", "R22", 7.1, 4],
  ["VRF outdoor unit", "Daikin", "RXYQ-20T", "R410A", 74, 4],
];

const METHODOLOGY = "Isometric HFC & ODS Recovery and Destruction";
const METHODOLOGY_VERSION = "1.0";

async function main() {
  console.log("\nSeeding Phase 1 data…\n");

  /* ---------------- Organisations ---------------- */
  const orgIds = new Map<string, string>();
  for (const org of ORGS) {
    const [existing] = await db
      .select({ id: organisation.id })
      .from(organisation)
      .where(eq(organisation.legalName, org.legalName))
      .limit(1);

    if (existing) {
      orgIds.set(org.key, existing.id);
      continue;
    }
    const [row] = await db
      .insert(organisation)
      .values({
        legalName: org.legalName,
        organisationType: org.organisationType as never,
        country: org.key === "vantage" ? "GB" : "AE",
        status: "active",
      })
      .returning({ id: organisation.id });
    orgIds.set(org.key, row.id);
  }
  console.log(`  ✓ ${ORGS.length} organisations`);

  /* ---------------- Users (through Better Auth, so passwords hash) ------------- */
  const userIds = new Map<string, string>();
  for (const u of USERS) {
    const [existing] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, u.email))
      .limit(1);

    if (existing) {
      userIds.set(u.email, existing.id);
    } else {
      await auth.api.signUpEmail({
        body: { email: u.email, password: PASSWORD, name: u.name },
      });
      const [created] = await db
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.email, u.email))
        .limit(1);
      if (!created) throw new Error(`Failed to create user ${u.email}`);
      userIds.set(u.email, created.id);
    }

    await db
      .update(userTable)
      .set({ organisationId: orgIds.get(u.org)!, status: "active" })
      .where(eq(userTable.email, u.email));
  }
  console.log(`  ✓ ${USERS.length} users`);

  /* ---------------- Project ---------------- */
  const adminId = userIds.get("admin@meridian.ae")!;
  const pmId = userIds.get("layla.hassan@meridian.ae")!;

  let [proj] = await db
    .select()
    .from(project)
    .where(eq(project.projectCode, "UAE-RFG-001"))
    .limit(1);

  if (!proj) {
    [proj] = await db
      .insert(project)
      .values({
        projectCode: "UAE-RFG-001",
        projectName: "UAE Refrigerant Recovery Pilot",
        proponentOrganisationId: orgIds.get("proponent")!,
        methodology: METHODOLOGY,
        methodologyVersion: METHODOLOGY_VERSION,
        country: "AE",
        startDate: "2026-03-01",
        endDate: "2026-08-31",
        status: "active",
        reportingTimezone: "Asia/Dubai",
        projectManagerId: pmId,
        createdBy: adminId,
      })
      .returning();
  }
  console.log(`  ✓ project ${proj.projectCode}`);

  await db
    .insert(projectConfig)
    .values({ projectId: proj.id, updatedBy: adminId })
    .onConflictDoNothing();
  console.log("  ✓ project configuration (defaults — see policy questions)");

  /* ---------------- Memberships ---------------- */
  for (const u of USERS) {
    await db
      .insert(projectMember)
      .values({
        projectId: proj.id,
        userId: userIds.get(u.email)!,
        role: u.role as never,
        status: "active",
        createdBy: adminId,
      })
      .onConflictDoNothing();
  }
  console.log(`  ✓ ${USERS.length} project memberships`);

  /* ---------------- Reporting periods ---------------- */
  const periods = [
    { start: "2025-09-01", end: "2026-02-28", status: "verified" as const },
    { start: "2026-03-01", end: "2026-08-31", status: "under_review" as const },
  ];
  for (const p of periods) {
    const existing = await db
      .select({ id: reportingPeriod.id })
      .from(reportingPeriod)
      .where(
        sql`${reportingPeriod.projectId} = ${proj.id} AND ${reportingPeriod.periodStart} = ${p.start}`,
      )
      .limit(1);
    if (existing.length > 0) continue;

    await db.insert(reportingPeriod).values({
      projectId: proj.id,
      periodStart: p.start,
      periodEnd: p.end,
      status: p.status,
      ...(p.status === "verified"
        ? { lockedAt: new Date("2026-03-14T09:20:00+04:00"), lockedBy: pmId }
        : {}),
    });
  }
  console.log(`  ✓ ${periods.length} reporting periods`);

  /* ---------------- Refrigerants ---------------- */
  const refrigerantIds = new Map<string, string>();
  for (const r of REFRIGERANTS) {
    const [existing] = await db
      .select({ id: refrigerant.id })
      .from(refrigerant)
      .where(
        sql`${refrigerant.refrigerantCode} = ${r.code} AND ${refrigerant.methodologyVersion} = ${METHODOLOGY_VERSION}`,
      )
      .limit(1);

    if (existing) {
      refrigerantIds.set(r.code, existing.id);
      continue;
    }
    const [row] = await db
      .insert(refrigerant)
      .values({
        refrigerantCode: r.code,
        refrigerantName: r.name,
        category: r.category as never,
        gwp: r.gwp,
        eligible: true,
        methodologyVersion: METHODOLOGY_VERSION,
      })
      .returning({ id: refrigerant.id });
    refrigerantIds.set(r.code, row.id);
  }
  console.log(`  ✓ ${REFRIGERANTS.length} refrigerants`);

  /* ---------------- Technicians ---------------- */
  const techs = [
    ["Ahmed Khan", "TEC-0041", "gulf", "UAE-RAC-88213", "2027-04-30", "active"],
    ["Bilal Rahman", "TEC-0042", "gulf", "UAE-RAC-88407", "2026-11-15", "active"],
    ["Fatima Al Suwaidi", "TEC-0043", "emirates", "UAE-RAC-90112", "2028-01-22", "active"],
    ["Rajesh Kumar", "TEC-0044", "emirates", "UAE-RAC-90455", "2026-09-30", "active"],
    ["Omar Haddad", "TEC-0045", "gulf", "UAE-RAC-91008", "2027-07-18", "suspended"],
  ] as const;

  for (const [name, ref, org, licence, expiry, status] of techs) {
    await db
      .insert(technician)
      .values({
        organisationId: orgIds.get(org)!,
        fullName: name,
        technicianReference: ref,
        licenceReference: licence,
        licenceExpiry: expiry,
        status: status as never,
      })
      .onConflictDoNothing();
  }
  console.log(`  ✓ ${techs.length} technicians`);

  /* ---------------- Collection points ---------------- */
  const siteIds: string[] = [];
  for (const [name, ref, address, lat, lng, type] of SITES) {
    const [existing] = await db
      .select({ id: collectionPoint.id })
      .from(collectionPoint)
      .where(
        sql`${collectionPoint.projectId} = ${proj.id} AND ${collectionPoint.siteReference} = ${ref}`,
      )
      .limit(1);

    if (existing) {
      siteIds.push(existing.id);
      continue;
    }
    const [row] = await db
      .insert(collectionPoint)
      .values({
        projectId: proj.id,
        name,
        siteReference: ref,
        address,
        latitude: lat,
        longitude: lng,
        country: "AE",
        siteType: type,
        createdBy: adminId,
      })
      .returning({ id: collectionPoint.id });
    siteIds.push(row.id);
  }
  console.log(`  ✓ ${SITES.length} collection points`);

  /* ---------------- Equipment ---------------- */
  let equipmentCount = 0;
  for (const [i, [type, make, model, gas, charge, siteIndex]] of EQUIPMENT_SEED.entries()) {
    const ref = `EQ-${String(400 + i * 7).padStart(5, "0")}`;
    const [existing] = await db
      .select({ id: equipment.id })
      .from(equipment)
      .where(
        sql`${equipment.projectId} = ${proj.id} AND ${equipment.equipmentReference} = ${ref}`,
      )
      .limit(1);
    if (existing) continue;

    await db.insert(equipment).values({
      projectId: proj.id,
      collectionPointId: siteIds[siteIndex],
      equipmentReference: ref,
      equipmentType: type,
      manufacturer: make,
      model,
      serialNumber: String(940000 + i * 4127),
      nameplateRefrigerantId: refrigerantIds.get(gas)!,
      nameplateCharge: charge.toFixed(3),
      operationalStatus: i % 9 === 0 ? "decommissioned" : "operational",
      createdBy: adminId,
    });
    equipmentCount += 1;
  }
  console.log(`  ✓ ${EQUIPMENT_SEED.length} equipment assets (${equipmentCount} new)`);

  /* ---------------- Containers ---------------- */
  let containerCount = 0;
  const containers = [
    ...Array.from({ length: 15 }, (_, i) => ({
      code: `C-${String(81 + i).padStart(4, "0")}`,
      type: i >= 12 ? "transport_cylinder" : "recovery_cylinder",
      tare: i >= 12 ? 18.4 : 12.2,
      capacity: i >= 12 ? 68 : 50,
      serial: `CYL-${10200 + i * 11}`,
    })),
    { code: "T-0004", type: "aggregation_tank", tare: 182, capacity: 500, serial: "TNK-40041" },
    { code: "T-0007", type: "aggregation_tank", tare: 182, capacity: 500, serial: "TNK-40072" },
  ];

  for (const c of containers) {
    const [existing] = await db
      .select({ id: container.id })
      .from(container)
      .where(
        sql`${container.projectId} = ${proj.id} AND ${container.containerCode} = ${c.code}`,
      )
      .limit(1);
    if (existing) continue;

    await db.insert(container).values({
      projectId: proj.id,
      containerCode: c.code,
      /* Opaque and unguessable — the QR carries only this (plan §21). */
      qrToken: crypto.randomUUID().replace(/-/g, ""),
      containerType: c.type as never,
      serialNumber: c.serial,
      tareWeight: c.tare.toFixed(3),
      maximumCapacity: c.capacity.toFixed(3),
      ownerOrganisationId: orgIds.get("alquoz")!,
      status: "empty",
      commissioningDate: "2026-02-18",
      createdBy: adminId,
    });
    containerCount += 1;
  }
  console.log(`  ✓ ${containers.length} containers (${containerCount} new)`);

  console.log(`\nDone. Sign in with any seeded email / ${PASSWORD}\n`);
  console.log("Recoveries and ledger movements are Phase 2/3 — they must be");
  console.log("created through the posting rules, not inserted directly.\n");

  await closeDb();
}

main().catch(async (error) => {
  console.error("\nSeed failed:\n", error);
  await closeDb();
  process.exit(1);
});
