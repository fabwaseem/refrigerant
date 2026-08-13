"use server";

import { revalidatePath } from "next/cache";
import { requireProjectAccess, requireUser } from "@/lib/auth/session";
import {
  createOrganisation,
  createProject,
  setMemberRole,
  setMemberStatus,
  updateOrganisation,
  updateProject,
  updateProjectConfig,
  type ConfigUpdate,
  type OrganisationInput,
  type ProjectInput,
  type ProjectUpdate,
} from "@/server/admin";
import {
  createCollectionPoint,
  createContainer,
  createEquipment,
  createRefrigerant,
  createTechnician,
  retireContainer,
  setCollectionPointStatus,
  setTechnicianStatus,
  updateTechnicianLicence,
  type CollectionPointInput,
  type ContainerInput,
  type EquipmentInput,
  type RefrigerantInput,
  type TechnicianInput,
} from "@/server/master-data";
import type { ProjectRole } from "@/lib/auth/permissions";

/**
 * Server actions for administration.
 *
 * Two authorisation shapes appear here, and the difference is deliberate:
 *
 *  - **Project-scoped** actions resolve `requireProjectAccess(projectId)` and the
 *    service checks the permission against the caller's role on that project.
 *  - **Pre-project** actions — creating an organisation, creating a project, adding a
 *    refrigerant — cannot be scoped to a project that does not exist yet, so they take
 *    the session user. That is the bootstrapping hole every system with an empty first
 *    state has; it is closed by requiring an active account, and noted as the place a
 *    multi-tenant deployment needs a platform role.
 */

export type ActionResult =
  | { ok: true; message: string; id?: string; reference?: string }
  | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  return {
    ok: false,
    error:
      error instanceof Error ? error.message : "Something went wrong. Nothing was saved.",
  };
}

function revalidateAdmin(projectId?: string) {
  for (const path of [
    "/dashboard",
    "/dashboard/projects",
    "/dashboard/organisations",
    "/dashboard/locations",
    "/dashboard/users",
    "/dashboard/configuration",
    "/dashboard/containers",
  ]) {
    revalidatePath(path);
  }
  void projectId;
}

/* -------------------------------------------------------------------------- */
/* Organisations                                                              */
/* -------------------------------------------------------------------------- */

export async function createOrganisationAction(
  input: OrganisationInput,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const row = await createOrganisation(user, input);
    revalidateAdmin();
    return { ok: true, message: `${row.legalName} created`, id: row.id };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateOrganisationAction(
  organisationId: string,
  input: Partial<OrganisationInput> & { status?: "active" | "suspended" | "closed" },
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const row = await updateOrganisation(user, organisationId, input);
    revalidateAdmin();
    return { ok: true, message: `${row.legalName} updated` };
  } catch (error) {
    return toResult(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Projects                                                                   */
/* -------------------------------------------------------------------------- */

export async function createProjectAction(input: ProjectInput): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const row = await createProject(user, input);
    revalidateAdmin(row.id);
    return {
      ok: true,
      message: `${row.projectCode} created — you are its administrator`,
      id: row.id,
      reference: row.projectCode,
    };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateProjectAction(
  projectId: string,
  input: ProjectUpdate,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await updateProject(access, projectId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.projectCode} updated` };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateProjectConfigAction(
  projectId: string,
  input: ConfigUpdate,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    await updateProjectConfig(access, projectId, input);
    revalidateAdmin(projectId);
    /* Every screen that reads a tolerance is affected. */
    revalidatePath("/dashboard/mass-balance");
    revalidatePath("/dashboard/movements/new");
    return {
      ok: true,
      message: "Configuration saved — it applies to future comparisons only",
    };
  } catch (error) {
    return toResult(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Members                                                                    */
/* -------------------------------------------------------------------------- */

export async function setMemberRoleAction(
  projectId: string,
  userId: string,
  role: ProjectRole,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    await setMemberRole(access, projectId, userId, role);
    revalidateAdmin(projectId);
    return { ok: true, message: `Role set to ${role.replace(/_/g, " ")}` };
  } catch (error) {
    return toResult(error);
  }
}

export async function setMemberStatusAction(
  projectId: string,
  userId: string,
  status: "active" | "revoked",
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    await setMemberStatus(access, projectId, userId, status);
    revalidateAdmin(projectId);
    return {
      ok: true,
      message: status === "active" ? "Access restored" : "Access revoked",
    };
  } catch (error) {
    return toResult(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Master data                                                                */
/* -------------------------------------------------------------------------- */

export async function createCollectionPointAction(
  projectId: string,
  input: CollectionPointInput,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await createCollectionPoint(access, projectId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.name} added`, id: row.id };
  } catch (error) {
    return toResult(error);
  }
}

export async function setCollectionPointStatusAction(
  projectId: string,
  id: string,
  status: "active" | "suspended" | "closed",
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    await setCollectionPointStatus(access, projectId, id, status);
    revalidateAdmin(projectId);
    return { ok: true, message: `Site marked ${status}` };
  } catch (error) {
    return toResult(error);
  }
}

export async function createEquipmentAction(
  projectId: string,
  input: EquipmentInput,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await createEquipment(access, projectId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.equipmentReference} added`, id: row.id };
  } catch (error) {
    return toResult(error);
  }
}

export async function createContainerAction(
  projectId: string,
  input: ContainerInput,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await createContainer(access, projectId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.containerCode} registered`, reference: row.containerCode };
  } catch (error) {
    return toResult(error);
  }
}

export async function retireContainerAction(
  projectId: string,
  containerId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await retireContainer(access, projectId, containerId, reason);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.containerCode} retired` };
  } catch (error) {
    return toResult(error);
  }
}

export async function createTechnicianAction(
  projectId: string,
  input: TechnicianInput,
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await createTechnician(access, projectId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.fullName} added`, id: row.id };
  } catch (error) {
    return toResult(error);
  }
}

export async function setTechnicianStatusAction(
  projectId: string,
  technicianId: string,
  status: "active" | "suspended" | "closed",
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await setTechnicianStatus(access, projectId, technicianId, status);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.fullName} marked ${status}` };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateTechnicianLicenceAction(
  projectId: string,
  technicianId: string,
  input: { licenceReference?: string | null; licenceExpiry?: string | null },
): Promise<ActionResult> {
  try {
    const access = await requireProjectAccess(projectId);
    const row = await updateTechnicianLicence(access, projectId, technicianId, input);
    revalidateAdmin(projectId);
    return { ok: true, message: `${row.fullName}'s licence updated` };
  } catch (error) {
    return toResult(error);
  }
}

export async function createRefrigerantAction(
  input: RefrigerantInput,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const row = await createRefrigerant(user, input);
    revalidateAdmin();
    return { ok: true, message: `${row.refrigerantCode} added`, id: row.id };
  } catch (error) {
    return toResult(error);
  }
}
