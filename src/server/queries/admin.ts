import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  collectionPoint,
  container,
  equipment,
  organisation,
  project,
  projectConfig,
  projectMember,
  refrigerant,
  technician,
  user as userTable,
} from "@/db/schema";

/**
 * Read models for the administration screens.
 *
 * Every list carries a **usage count** — how many ledger rows point at each record.
 * That is the number an administrator actually needs: it is the difference between
 * "this site was a mistake" and "this site is on four hundred recoveries and can only
 * be closed, never removed".
 */

/*
 * Correlated subqueries here write the outer column **fully qualified in the SQL
 * itself** — `"organisation"."id"`, not `${organisation.id}`.
 *
 * Drizzle only qualifies a column reference when the query has a join. In a
 * single-table select `${organisation.id}` renders as bare `"id"`, which inside
 * `FROM project WHERE proponent_organisation_id = "id"` binds to `project.id` — the
 * row is compared to itself and the count is silently zero. No error, just a wrong
 * number on an administration screen, which is the worst kind of wrong.
 *
 * Aliasing the inner table does not help: `FROM project pr` still exposes `pr.id` as
 * bare `id`. Only explicit qualification of the outer reference is safe.
 */
const orgName = sql<string>`COALESCE(${organisation.tradingName}, ${organisation.legalName})`;

/* -------------------------------------------------------------------------- */
/* Projects                                                                   */
/* -------------------------------------------------------------------------- */

export async function listProjects(userId: string) {
  return db
    .select({
      id: project.id,
      projectCode: project.projectCode,
      projectName: project.projectName,
      methodology: project.methodology,
      methodologyVersion: project.methodologyVersion,
      country: project.country,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      proponent: orgName,
      role: projectMember.role,
      memberStatus: projectMember.status,
      recoveries: sql<number>`(
        SELECT count(*)::int FROM recovery_event re WHERE re.project_id = ${project.id}
      )`,
      containers: sql<number>`(
        SELECT count(*)::int FROM container ct WHERE ct.project_id = ${project.id}
      )`,
      held: sql<string>`(
        SELECT COALESCE(SUM(container_balance(c.id)), 0)
        FROM container c WHERE c.project_id = ${project.id}
      )`,
    })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .leftJoin(organisation, eq(organisation.id, project.proponentOrganisationId))
    .where(eq(projectMember.userId, userId))
    .orderBy(asc(project.projectCode));
}

export async function getProjectAdmin(projectId: string) {
  const [row] = await db
    .select({
      project,
      config: projectConfig,
      proponent: orgName,
      proponentId: organisation.id,
      managerName: userTable.name,
    })
    .from(project)
    .leftJoin(projectConfig, eq(projectConfig.projectId, project.id))
    .leftJoin(organisation, eq(organisation.id, project.proponentOrganisationId))
    .leftJoin(userTable, eq(userTable.id, project.projectManagerId))
    .where(eq(project.id, projectId))
    .limit(1);

  return row ?? null;
}

/* -------------------------------------------------------------------------- */
/* Organisations                                                              */
/* -------------------------------------------------------------------------- */

export async function listOrganisations() {
  return db
    .select({
      id: organisation.id,
      legalName: organisation.legalName,
      tradingName: organisation.tradingName,
      organisationType: organisation.organisationType,
      registrationNumber: organisation.registrationNumber,
      country: organisation.country,
      contactName: organisation.contactName,
      contactEmail: organisation.contactEmail,
      status: organisation.status,
      /* Where this organisation is actually used — it decides whether it can be
         closed without leaving a dangling reference on a live record. */
      projects: sql<number>`(
        SELECT count(*)::int FROM project pr WHERE pr.proponent_organisation_id = "organisation"."id"
      )`,
      technicians: sql<number>`(
        SELECT count(*)::int FROM technician tc WHERE tc.organisation_id = "organisation"."id"
      )`,
      sites: sql<number>`(
        SELECT count(*)::int FROM collection_point cp WHERE cp.organisation_id = "organisation"."id"
      )`,
    })
    .from(organisation)
    .orderBy(asc(organisation.organisationType), asc(organisation.legalName));
}

/* -------------------------------------------------------------------------- */
/* Members                                                                    */
/* -------------------------------------------------------------------------- */

export async function listMembers(projectId: string) {
  return db
    .select({
      userId: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: projectMember.role,
      status: projectMember.status,
      accountStatus: userTable.status,
      organisation: orgName,
      since: projectMember.createdAt,
    })
    .from(projectMember)
    .innerJoin(userTable, eq(userTable.id, projectMember.userId))
    .leftJoin(organisation, eq(organisation.id, userTable.organisationId))
    .where(eq(projectMember.projectId, projectId))
    .orderBy(asc(projectMember.role), asc(userTable.name));
}

/** Accounts that exist but hold no membership on this project. */
export async function listUnassignedUsers(projectId: string) {
  return db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      status: userTable.status,
      organisation: orgName,
    })
    .from(userTable)
    .leftJoin(organisation, eq(organisation.id, userTable.organisationId))
    .where(
      sql`NOT EXISTS (
        SELECT 1 FROM project_member pm
        WHERE pm.user_id = ${userTable.id} AND pm.project_id = ${projectId}::uuid
      )`,
    )
    .orderBy(asc(userTable.name));
}

/* -------------------------------------------------------------------------- */
/* Collection points and equipment                                            */
/* -------------------------------------------------------------------------- */

export async function listCollectionPoints(projectId: string) {
  return db
    .select({
      id: collectionPoint.id,
      name: collectionPoint.name,
      siteReference: collectionPoint.siteReference,
      address: collectionPoint.address,
      country: collectionPoint.country,
      siteType: collectionPoint.siteType,
      contactPerson: collectionPoint.contactPerson,
      latitude: collectionPoint.latitude,
      longitude: collectionPoint.longitude,
      status: collectionPoint.status,
      organisation: orgName,
      equipmentCount: sql<number>`(
        SELECT count(*)::int FROM equipment eq WHERE eq.collection_point_id = ${collectionPoint.id}
      )`,
      recoveryCount: sql<number>`(
        SELECT count(*)::int FROM recovery_event re WHERE re.collection_point_id = ${collectionPoint.id}
      )`,
    })
    .from(collectionPoint)
    .leftJoin(organisation, eq(organisation.id, collectionPoint.organisationId))
    .where(eq(collectionPoint.projectId, projectId))
    .orderBy(asc(collectionPoint.name));
}

export async function listEquipment(projectId: string) {
  return db
    .select({
      id: equipment.id,
      equipmentReference: equipment.equipmentReference,
      equipmentType: equipment.equipmentType,
      manufacturer: equipment.manufacturer,
      model: equipment.model,
      serialNumber: equipment.serialNumber,
      nameplateCharge: equipment.nameplateCharge,
      operationalStatus: equipment.operationalStatus,
      status: equipment.status,
      site: collectionPoint.name,
      refrigerant: refrigerant.refrigerantCode,
      recoveryCount: sql<number>`(
        SELECT count(*)::int FROM recovery_event re WHERE re.equipment_id = ${equipment.id}
      )`,
    })
    .from(equipment)
    .leftJoin(collectionPoint, eq(collectionPoint.id, equipment.collectionPointId))
    .leftJoin(refrigerant, eq(refrigerant.id, equipment.nameplateRefrigerantId))
    .where(eq(equipment.projectId, projectId))
    .orderBy(asc(equipment.equipmentReference));
}

/* -------------------------------------------------------------------------- */
/* Containers, technicians, refrigerants                                      */
/* -------------------------------------------------------------------------- */

export async function listContainersAdmin(projectId: string) {
  return db
    .select({
      id: container.id,
      containerCode: container.containerCode,
      containerType: container.containerType,
      serialNumber: container.serialNumber,
      tareWeight: container.tareWeight,
      maximumCapacity: container.maximumCapacity,
      status: container.status,
      commissioningDate: container.commissioningDate,
      owner: orgName,
      location: collectionPoint.name,
      balance: sql<string>`container_balance(${container.id})`,
      movementCount: sql<number>`(
        SELECT count(*)::int FROM material_movement mm
        WHERE mm.source_container_id = ${container.id}
           OR mm.destination_container_id = ${container.id}
      )`,
    })
    .from(container)
    .leftJoin(organisation, eq(organisation.id, container.ownerOrganisationId))
    .leftJoin(collectionPoint, eq(collectionPoint.id, container.currentLocationId))
    .where(eq(container.projectId, projectId))
    .orderBy(asc(container.containerCode));
}

export async function listTechnicians() {
  return db
    .select({
      id: technician.id,
      fullName: technician.fullName,
      technicianReference: technician.technicianReference,
      licenceReference: technician.licenceReference,
      licenceExpiry: technician.licenceExpiry,
      email: technician.email,
      phone: technician.phone,
      status: technician.status,
      organisation: orgName,
      organisationId: technician.organisationId,
      /* Asked of the database rather than computed at render: "soon" depends on now,
         and a server component that calls Date.now() while rendering is exactly the
         impurity the React compiler refuses to memoise. */
      licenceExpiringSoon: sql<boolean>`(
        ${technician.licenceExpiry} IS NOT NULL
        AND ${technician.licenceExpiry} < CURRENT_DATE + INTERVAL '90 days'
      )`,
      recoveryCount: sql<number>`(
        SELECT count(*)::int FROM recovery_event re WHERE re.technician_id = ${technician.id}
      )`,
    })
    .from(technician)
    .leftJoin(organisation, eq(organisation.id, technician.organisationId))
    .orderBy(asc(technician.fullName));
}

export async function listRefrigerants() {
  return db
    .select({
      id: refrigerant.id,
      refrigerantCode: refrigerant.refrigerantCode,
      refrigerantName: refrigerant.refrigerantName,
      category: refrigerant.category,
      gwp: refrigerant.gwp,
      eligible: refrigerant.eligible,
      methodologyVersion: refrigerant.methodologyVersion,
      effectiveFrom: refrigerant.effectiveFrom,
      effectiveTo: refrigerant.effectiveTo,
      usageCount: sql<number>`(
        SELECT count(*)::int FROM recovery_event re WHERE re.refrigerant_id = "refrigerant"."id"
      )`,
    })
    .from(refrigerant)
    .orderBy(asc(refrigerant.methodologyVersion), asc(refrigerant.refrigerantCode));
}

/* -------------------------------------------------------------------------- */
/* Evidence and audit — the two remaining read-only admin screens             */
/* -------------------------------------------------------------------------- */

export async function listEvidence(projectId: string, limit = 200) {
  const result = await db.execute(sql`
    SELECT
      ev.id, ev.document_type AS "documentType", ev.entity_type AS "entityType",
      ev.entity_id AS "entityId", ev.filename, ev.mime_type AS "mimeType",
      ev.file_size AS "fileSize", ev.checksum_sha256 AS "checksum",
      ev.uploaded_by_name AS "uploadedBy", ev.uploaded_at AS "uploadedAt",
      ev.version, ev.status,
      COALESCE(
        r.recovery_reference, c.container_code, s.sample_reference,
        sh.shipment_reference, d.destruction_reference
      ) AS "entityLabel"
    FROM evidence_file ev
    LEFT JOIN recovery_event r     ON ev.entity_type = 'recovery_event'    AND r.id  = ev.entity_id
    LEFT JOIN container c          ON ev.entity_type = 'container'         AND c.id  = ev.entity_id
    LEFT JOIN sample s             ON ev.entity_type = 'sample'            AND s.id  = ev.entity_id
    LEFT JOIN shipment sh          ON ev.entity_type = 'shipment'          AND sh.id = ev.entity_id
    LEFT JOIN destruction_event d  ON ev.entity_type = 'destruction_event' AND d.id  = ev.entity_id
    WHERE ev.project_id = ${projectId}::uuid
    ORDER BY ev.uploaded_at DESC
    LIMIT ${limit}
  `);

  return result.rows as unknown as {
    id: string;
    documentType: string;
    entityType: string;
    entityId: string;
    entityLabel: string | null;
    filename: string;
    mimeType: string;
    fileSize: string;
    checksum: string;
    uploadedBy: string | null;
    uploadedAt: string | Date;
    version: number;
    status: string;
  }[];
}

export async function listAudit(projectId: string, limit = 300) {
  const { auditEvent } = await import("@/db/schema");

  return db
    .select()
    .from(auditEvent)
    .where(eq(auditEvent.projectId, projectId))
    .orderBy(desc(auditEvent.occurredAt))
    .limit(limit);
}

/** Options every admin form needs. */
export async function getFormOptions(projectId: string) {
  const [orgs, sites, gases] = await Promise.all([
    db
      .select({
        id: organisation.id,
        name: orgName,
        organisationType: organisation.organisationType,
      })
      .from(organisation)
      .where(eq(organisation.status, "active"))
      .orderBy(asc(organisation.legalName)),
    db
      .select({ id: collectionPoint.id, name: collectionPoint.name })
      .from(collectionPoint)
      .where(
        and(eq(collectionPoint.projectId, projectId), eq(collectionPoint.status, "active")),
      )
      .orderBy(asc(collectionPoint.name)),
    db
      .select({
        id: refrigerant.id,
        code: refrigerant.refrigerantCode,
        methodologyVersion: refrigerant.methodologyVersion,
      })
      .from(refrigerant)
      .orderBy(asc(refrigerant.refrigerantCode)),
  ]);

  return { organisations: orgs, sites, refrigerants: gases };
}
