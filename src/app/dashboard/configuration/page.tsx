import type { Metadata } from "next";
import { Page, PageHeader, EmptyState, Panel } from "@/components/dashboard/page-shell";
import { ConfigForm } from "./config-form";
import { requireDashboardContext } from "@/server/context";
import { getProjectAdmin } from "@/server/queries/admin";
import { roleHasPermission } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "Configuration" };

/**
 * Live data — plan §3.7.
 *
 * Every rule that varies by protocol version, country or project lives here rather
 * than in code, which is the whole reason `project_config` is a table.
 */
export default async function ConfigurationPage() {
  const { activeProject, role } = await requireDashboardContext();
  const record = await getProjectAdmin(activeProject.id);

  if (!record?.config) {
    return (
      <Page>
        <PageHeader title="Configuration" />
        <Panel bodyClassName="p-4">
          <EmptyState
            title="This project has no configuration row"
            detail="Projects created through the setup flow get one automatically. This one predates that, or was created directly in the database."
          />
        </Panel>
      </Page>
    );
  }

  const config = record.config;

  return (
    <Page>
      <PageHeader
        title="Configuration"
        meta={
          <>
            {record.project.projectCode} · {record.project.methodology}{" "}
            {record.project.methodologyVersion}
          </>
        }
      />
      <ConfigForm
        projectId={activeProject.id}
        canEdit={roleHasPermission(role, "project.configure")}
        initial={{
          toleranceReceiptKg: config.toleranceReceiptKg,
          toleranceTransferKg: config.toleranceTransferKg,
          toleranceShipmentPercent: config.toleranceShipmentPercent,
          toleranceCompositionPercent: config.toleranceCompositionPercent,
          severityMaterialMultiplier: config.severityMaterialMultiplier,
          severityBlockingMultiplier: config.severityBlockingMultiplier,
          requireEquipmentPhoto: config.requireEquipmentPhoto,
          requireNameplatePhoto: config.requireNameplatePhoto,
          requireWeighingPhoto: config.requireWeighingPhoto,
          requireScaleCalibration: config.requireScaleCalibration,
          requireAttestation: config.requireAttestation,
          blockOverCapacity: config.blockOverCapacity,
        }}
      />
    </Page>
  );
}
