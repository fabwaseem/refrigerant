import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, db } from "../index";
import {
  collectionPoint,
  container,
  project,
  projectConfig,
  projectMember,
  technician,
  user as userTable,
} from "../schema";
import type { ProjectAccess, SessionUser } from "@/lib/auth/session";
import {
  createOrganisation,
  createProject,
  isFirstRun,
  setMemberRole,
  setMemberStatus,
  updateProject,
  updateProjectConfig,
} from "@/server/admin";
import {
  createCollectionPoint,
  createContainer,
  createEquipment,
  createTechnician,
  retireContainer,
  setTechnicianStatus,
} from "@/server/master-data";
import { postMaterialEvent } from "@/server/ledger";
import { listMembers, listOrganisations, listProjects } from "@/server/queries/admin";

/**
 * Phase 9 — administration.
 *
 * The product could not onboard itself: every route that creates a project sat behind
 * a gate that required already having one. These tests cover the way out, and the two
 * rules that make administration safe to expose —
 *
 *   - nothing is hard-deleted (REQ-74);
 *   - the methodology freezes once material exists (REQ-01).
 *
 * Run with:  pnpm test:phase9
 */

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  ✗ ${name}`);
    console.log(`      ${(error as Error).message.split("\n")[0]}`);
  }
}

function section(title: string) {
  console.log(`\n${title}\n`);
}

async function expectRejected(fn: () => Promise<unknown>, matching: RegExp) {
  let threw = false;
  try {
    await fn();
  } catch (error) {
    threw = true;
    assert.match((error as Error).message, matching);
  }
  assert.ok(threw, "expected this to be rejected, but it succeeded");
}

/* ========================================================================== */

async function main() {
  console.log("\nPhase 9 — administration\n" + "=".repeat(48));

  const suffix = randomUUID().slice(0, 8);

  const [founder] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Founding Admin",
      email: `p9-${randomUUID().slice(0, 8)}@example.com`,
      status: "active",
    })
    .returning();

  const [colleague] = await db
    .insert(userTable)
    .values({
      id: randomUUID(),
      name: "Second Admin",
      email: `p9b-${randomUUID().slice(0, 8)}@example.com`,
      status: "active",
    })
    .returning();

  const founderUser: SessionUser = {
    id: founder.id,
    name: founder.name,
    email: founder.email,
    organisationId: null,
    status: "active",
  };

  const suspendedUser: SessionUser = { ...founderUser, status: "suspended" };

  /* ================= Bootstrapping ================= */
  section("W1 · A deployment can onboard itself");

  await test("isFirstRun reports whether anything exists", async () => {
    /* Other suites may have left projects behind, so this asserts the shape of the
       answer rather than a specific value. */
    assert.equal(typeof (await isFirstRun()), "boolean");
  });

  await test("a suspended account cannot create anything", async () => {
    await expectRejected(
      () =>
        createOrganisation(suspendedUser, {
          legalName: "Should not exist",
          organisationType: "proponent",
          country: "AE",
        }),
      /account is not active/i,
    );
  });

  let org: Awaited<ReturnType<typeof createOrganisation>>;

  await test("an organisation can be created before any project exists", async () => {
    org = await createOrganisation(founderUser, {
      legalName: `P9 Proponent ${suffix}`,
      organisationType: "proponent",
      country: "AE",
      contactEmail: "ops@example.com",
    });

    assert.equal(org.status, "active");
    assert.equal(org.organisationType, "proponent");
  });

  let proj: Awaited<ReturnType<typeof createProject>>;

  await test("creating a project also creates its config and admin membership", async () => {
    proj = await createProject(founderUser, {
      projectCode: `p9-${suffix}`,
      projectName: "Phase 9 project",
      proponentOrganisationId: org.id,
      methodology: "Isometric HFC & ODS",
      methodologyVersion: "1.0",
      country: "AE",
    });

    /* Upper-cased: the code appears in every reference the project generates. */
    assert.equal(proj.projectCode, `P9-${suffix.toUpperCase()}`);

    const [config] = await db
      .select()
      .from(projectConfig)
      .where(eq(projectConfig.projectId, proj.id))
      .limit(1);
    assert.ok(config, "a project without configuration cannot accept a transaction");
    assert.equal(config.toleranceTransferKg, "0.300");

    const [membership] = await db
      .select()
      .from(projectMember)
      .where(
        and(eq(projectMember.projectId, proj.id), eq(projectMember.userId, founder.id)),
      )
      .limit(1);
    assert.equal(membership?.role, "admin", "the creator must be able to reach it");
  });

  const admin: ProjectAccess = {
    user: founderUser,
    projectId: proj!.id,
    role: "admin",
  };
  const verifier: ProjectAccess = { ...admin, role: "verifier" };

  await test("a project code is not reusable", async () => {
    await expectRejected(
      () =>
        createProject(founderUser, {
          projectCode: proj.projectCode,
          projectName: "Duplicate",
          proponentOrganisationId: org.id,
          methodology: "Test",
          methodologyVersion: "1.0",
          country: "AE",
        }),
      /already in use/i,
    );
  });

  await test("a code that cannot appear in a reference is refused", async () => {
    await expectRejected(
      () =>
        createProject(founderUser, {
          projectCode: "bad code!",
          projectName: "Invalid",
          proponentOrganisationId: org.id,
          methodology: "Test",
          methodologyVersion: "1.0",
          country: "AE",
        }),
      /letters, digits and hyphens/i,
    );
  });

  await test("the new project appears in its creator's list", async () => {
    const rows = await listProjects(founder.id);
    const found = rows.find((r) => r.id === proj.id);
    assert.ok(found);
    assert.equal(found.role, "admin");
    assert.equal(found.recoveries, 0);
  });

  /* ================= Configuration ================= */
  section("Configuration");

  await test("a verifier cannot change the rules", async () => {
    await expectRejected(
      () => updateProjectConfig(verifier, proj.id, { toleranceTransferKg: "9.000" }),
      /does not hold "project.configure"/,
    );
  });

  await test("tolerances are stored exactly as decimals", async () => {
    const row = await updateProjectConfig(admin, proj.id, {
      toleranceTransferKg: "0.250",
      toleranceReceiptKg: "0.750",
    });
    assert.equal(row.toleranceTransferKg, "0.250");
    assert.equal(row.toleranceReceiptKg, "0.750");
  });

  await test("a multiplier below 1 is refused", async () => {
    await expectRejected(
      () => updateProjectConfig(admin, proj.id, { severityMaterialMultiplier: "0.5" }),
      /below 1 would make a variance inside tolerance more severe/i,
    );
  });

  await test("blocking below material is refused", async () => {
    await expectRejected(
      () =>
        updateProjectConfig(admin, proj.id, {
          severityMaterialMultiplier: "5",
          severityBlockingMultiplier: "2",
        }),
      /must be at least the material one/i,
    );
  });

  await test("a tolerance with too many decimals is refused, not rounded", async () => {
    await expectRejected(
      () => updateProjectConfig(admin, proj.id, { toleranceTransferKg: "0.12345" }),
      /decimal places/i,
    );
  });

  /* ================= Members ================= */
  section("Members");

  await test("a role can be granted and changed", async () => {
    await setMemberRole(admin, proj.id, colleague.id, "technician");
    let members = await listMembers(proj.id);
    assert.equal(members.find((m) => m.userId === colleague.id)?.role, "technician");

    await setMemberRole(admin, proj.id, colleague.id, "project_manager");
    members = await listMembers(proj.id);
    assert.equal(members.find((m) => m.userId === colleague.id)?.role, "project_manager");
  });

  await test("a technician cannot manage members", async () => {
    const technicianAccess: ProjectAccess = { ...admin, role: "technician" };
    await expectRejected(
      () => setMemberRole(technicianAccess, proj.id, colleague.id, "admin"),
      /does not hold "user.manage"/,
    );
  });

  await test("the last active administrator cannot demote themselves", async () => {
    await expectRejected(
      () => setMemberRole(admin, proj.id, founder.id, "technician"),
      /only active administrator/i,
    );
  });

  await test("nor revoke their own access", async () => {
    await expectRejected(
      () => setMemberStatus(admin, proj.id, founder.id, "revoked"),
      /only active administrator/i,
    );
  });

  await test("with a second administrator, the first may step down", async () => {
    await setMemberRole(admin, proj.id, colleague.id, "admin");
    const stepped = await setMemberRole(admin, proj.id, founder.id, "technician");
    assert.equal(stepped.role, "technician");

    /* Put it back so the rest of the suite still has an administrator. */
    const colleagueAdmin: ProjectAccess = {
      ...admin,
      user: { ...founderUser, id: colleague.id, name: colleague.name },
    };
    await setMemberRole(colleagueAdmin, proj.id, founder.id, "admin");
  });

  await test("revoking access keeps the membership row", async () => {
    await setMemberStatus(admin, proj.id, colleague.id, "revoked");
    const members = await listMembers(proj.id);
    const row = members.find((m) => m.userId === colleague.id);

    assert.ok(row, "REQ-74: the row is kept so an auditor can see who had access when");
    assert.equal(row.status, "revoked");

    await setMemberStatus(admin, proj.id, colleague.id, "active");
  });

  /* ================= Master data ================= */
  section("Master data");

  let site: Awaited<ReturnType<typeof createCollectionPoint>>;

  await test("a collection point is created and its reference is unique", async () => {
    site = await createCollectionPoint(admin, proj.id, {
      name: "P9 site",
      siteReference: `S9-${suffix}`,
    });
    assert.equal(site.status, "active");

    await expectRejected(
      () =>
        createCollectionPoint(admin, proj.id, {
          name: "Duplicate",
          siteReference: `S9-${suffix}`,
        }),
      /already used on this project/i,
    );
  });

  await test("equipment must belong to a site on the same project", async () => {
    const [otherProject] = await db
      .insert(project)
      .values({
        projectCode: `P9X-${suffix}`,
        projectName: "Other",
        proponentOrganisationId: org.id,
        methodology: "Test",
        methodologyVersion: "1.0",
        country: "AE",
        status: "active",
      })
      .returning();

    const [foreignSite] = await db
      .insert(collectionPoint)
      .values({
        projectId: otherProject.id,
        name: "Elsewhere",
        siteReference: `SX-${suffix}`,
      })
      .returning();

    await expectRejected(
      () =>
        createEquipment(admin, proj.id, {
          collectionPointId: foreignSite.id,
          equipmentReference: `EQ-${suffix}`,
          equipmentType: "Chiller",
        }),
      /not on this project/i,
    );
  });

  await test("a container is registered with an unguessable QR token", async () => {
    const first = await createContainer(admin, proj.id, {
      containerCode: `P9-C1-${suffix}`,
      containerType: "recovery_cylinder",
      tareWeight: "12.000",
      maximumCapacity: "50.000",
    });
    const second = await createContainer(admin, proj.id, {
      containerCode: `P9-C2-${suffix}`,
      containerType: "recovery_cylinder",
      tareWeight: "12.000",
      maximumCapacity: "50.000",
    });

    assert.notEqual(first.qrToken, second.qrToken);
    assert.ok(first.qrToken.length >= 32, "a short token is a guessable one");
    assert.ok(
      !first.qrToken.includes(first.containerCode),
      "the payload must not be derivable from the code printed beside it",
    );
  });

  await test("a zero tare weight is refused", async () => {
    await expectRejected(
      () =>
        createContainer(admin, proj.id, {
          containerCode: `P9-BAD-${suffix}`,
          containerType: "drum",
          tareWeight: "0",
          maximumCapacity: "50.000",
        }),
      /Tare weight must be greater than zero/i,
    );
  });

  await test("a container holding material cannot be retired", async () => {
    const holding = await createContainer(admin, proj.id, {
      containerCode: `P9-FULL-${suffix}`,
      containerType: "recovery_cylinder",
      tareWeight: "12.000",
      maximumCapacity: "50.000",
    });

    await postMaterialEvent({
      access: admin,
      eventType: "adjustment",
      occurredAt: new Date("2026-06-01T09:00:00Z"),
      lines: [
        {
          sourceContainerId: null,
          destinationContainerId: holding.id,
          quantity: "5.000",
        },
      ],
    });

    await expectRejected(
      () =>
        retireContainer(
          admin,
          proj.id,
          holding.id,
          "Attempting to retire a container that still holds refrigerant.",
        ),
      /still holds/i,
    );
  });

  await test("an empty container retires with a reason, and is closed not deleted", async () => {
    const empty = await createContainer(admin, proj.id, {
      containerCode: `P9-EMPTY-${suffix}`,
      containerType: "drum",
      tareWeight: "20.000",
      maximumCapacity: "200.000",
    });

    await expectRejected(
      () => retireContainer(admin, proj.id, empty.id, "no"),
      /requires a reason/i,
    );

    const retired = await retireContainer(
      admin,
      proj.id,
      empty.id,
      "Failed hydrostatic test at the five-year inspection.",
    );
    assert.equal(retired.status, "closed");

    const [still] = await db
      .select({ id: container.id })
      .from(container)
      .where(eq(container.id, empty.id))
      .limit(1);
    assert.ok(still, "REQ-74: retired means closed, never removed");
  });

  await test("a suspended technician is kept, not deleted", async () => {
    const tech = await createTechnician(admin, proj.id, {
      organisationId: org.id,
      fullName: "P9 Technician",
      technicianReference: `T9-${suffix}`,
      licenceExpiry: "2030-01-01",
    });

    const suspended = await setTechnicianStatus(admin, proj.id, tech.id, "suspended");
    assert.equal(suspended.status, "suspended");

    const [still] = await db
      .select({ id: technician.id })
      .from(technician)
      .where(eq(technician.id, tech.id))
      .limit(1);
    assert.ok(still, "their past work is still valid and must stay attributable");
  });

  /* ================= REQ-01 ================= */
  section("REQ-01 · Methodology freezes once material exists");

  await test("the methodology can be corrected while the project is empty", async () => {
    /* A fresh project: `proj` has had material posted against it by the container
       tests above, and the whole point of this rule is that the freeze depends on
       whether anything has been recorded. */
    const empty = await createProject(founderUser, {
      projectCode: `P9E-${suffix}`,
      projectName: "Untouched",
      proponentOrganisationId: org.id,
      methodology: "Isometric HFC & ODS",
      methodologyVersion: "1.0",
      country: "AE",
    });

    const emptyAdmin: ProjectAccess = { ...admin, projectId: empty.id };
    const updated = await updateProject(emptyAdmin, empty.id, {
      methodologyVersion: "1.1",
    });
    assert.equal(updated.methodologyVersion, "1.1");
  });

  await test("once material is posted, it cannot be changed", async () => {
    /* `proj` carries the adjustment the container tests posted. */
    await expectRejected(
      () => updateProject(admin, proj.id, { methodologyVersion: "2.0" }),
      /cannot be changed/i,
    );
  });

  await test("other project fields remain editable after the freeze", async () => {
    const updated = await updateProject(admin, proj.id, {
      projectName: "Phase 9 project, renamed",
    });
    assert.equal(updated.projectName, "Phase 9 project, renamed");
    assert.equal(
      updated.methodologyVersion,
      "1.0",
      "an unrelated edit must not disturb the frozen methodology",
    );
  });

  /* ================= Read models ================= */
  section("Read models");

  await test("the organisation list counts where each one is actually used", async () => {
    const rows = await listOrganisations();
    const found = rows.find((r) => r.id === org.id);
    assert.ok(found, "the organisation is missing from the list");

    /* Counted independently, so this cannot pass by both sides being wrong the same
       way. It caught a real defect: Drizzle renders a column reference unqualified in
       a single-table select, so the correlated subquery compared project.id to
       itself and every usage count was silently zero. */
    const expected = await db.execute(sql`
      SELECT
        (SELECT count(*)::int FROM project WHERE proponent_organisation_id = ${org.id}::uuid) AS "projects",
        (SELECT count(*)::int FROM technician WHERE organisation_id = ${org.id}::uuid) AS "technicians",
        (SELECT count(*)::int FROM collection_point WHERE organisation_id = ${org.id}::uuid) AS "sites"
    `);
    const truth = expected.rows[0] as Record<string, number>;

    assert.ok(Number(truth.projects) >= 2, "the fixture should have created projects");
    assert.equal(Number(found.projects), Number(truth.projects), "project count");
    assert.equal(Number(found.technicians), Number(truth.technicians), "technician count");
    assert.equal(Number(found.sites), Number(truth.sites), "site count");
  });

  /* ---------------- cleanup ---------------- */
  /* Session-scoped, for the reason documented in phase3.ts. */
  await db.execute(sql`SET session_replication_role = replica`);

  const projectCodes = sql`(SELECT id FROM project WHERE project_code LIKE ${`P9%${suffix.toUpperCase()}`} OR project_code LIKE ${`P9X-${suffix}`} OR project_code LIKE ${`P9E-${suffix.toUpperCase()}`})`;

  await db.execute(sql`DELETE FROM audit_event WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM material_movement WHERE event_id IN (SELECT id FROM material_event WHERE project_id IN ${projectCodes})`);
  await db.execute(sql`DELETE FROM material_event WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM container WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM equipment WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM collection_point WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM project_member WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM reporting_period WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM reference_sequence WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM project_config WHERE project_id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM project WHERE id IN ${projectCodes}`);
  await db.execute(sql`DELETE FROM technician WHERE organisation_id = ${org!.id}::uuid`);
  await db.execute(sql`DELETE FROM "user" WHERE id IN (${founder.id}, ${colleague.id})`);
  await db.execute(sql`DELETE FROM organisation WHERE id = ${org!.id}::uuid`);

  await db.execute(sql`SET session_replication_role = DEFAULT`);

  console.log("\n" + "=".repeat(48));
  console.log(`${passed} passed, ${failed} failed\n`);

  await closeDb();
  if (failed > 0) process.exit(1);
}

main().catch(async (error) => {
  console.error("\nTest run crashed:\n", error);
  await closeDb();
  process.exit(1);
});
