"use client";

import {
  CreateForm,
  InlineAction,
  type FormValues,
} from "@/components/dashboard/admin-form";
import { createContainerAction, retireContainerAction } from "../admin-actions";
import type { ContainerInput } from "@/server/master-data";

const TYPES: { value: ContainerInput["containerType"]; label: string }[] = [
  { value: "recovery_cylinder", label: "Recovery cylinder" },
  { value: "transport_cylinder", label: "Transport cylinder" },
  { value: "storage_cylinder", label: "Storage cylinder" },
  { value: "drum", label: "Drum" },
  { value: "aggregation_tank", label: "Aggregation tank" },
  { value: "destruction_feed", label: "Destruction feed" },
];

export function ContainerForm({
  projectId,
  organisations,
  sites,
  canCreate,
}: {
  projectId: string;
  organisations: { id: string; name: string }[];
  sites: { id: string; name: string }[];
  canCreate: boolean;
}) {
  return (
    <CreateForm
      title="Register container"
      buttonLabel="Register container"
      submitLabel="Register"
      disabled={!canCreate}
      disabledReason="Your role cannot register containers."
      fields={[
        {
          kind: "text",
          name: "containerCode",
          label: "Container code",
          required: true,
          mono: true,
          hint: "The code stencilled on the cylinder. Unique within this project.",
        },
        {
          kind: "select",
          name: "containerType",
          label: "Type",
          required: true,
          options: TYPES.map((t) => ({ value: t.value, label: t.label })),
        },
        {
          kind: "number",
          name: "tareWeight",
          label: "Tare weight (kg)",
          required: true,
          hint: "Subtracted from every gross weighing to derive the net. Get it wrong and every receipt on this container is wrong.",
        },
        {
          kind: "number",
          name: "maximumCapacity",
          label: "Maximum capacity (kg)",
          required: true,
          hint: "A movement that would exceed this is refused, unless the project configuration says otherwise.",
        },
        { kind: "text", name: "serialNumber", label: "Serial number", mono: true },
        { kind: "date", name: "commissioningDate", label: "Commissioned" },
        {
          kind: "select",
          name: "ownerOrganisationId",
          label: "Owner",
          options: organisations.map((o) => ({ value: o.id, label: o.name })),
        },
        {
          kind: "select",
          name: "currentLocationId",
          label: "Current location",
          options: sites.map((s) => ({ value: s.id, label: s.name })),
        },
        { kind: "textarea", name: "notes", label: "Notes", wide: true },
      ]}
      note="A QR token is generated automatically and is not derived from the container code — a label whose payload can be guessed from the code printed beside it is a suggestion, not an identifier."
      onSubmit={(values: FormValues) =>
        createContainerAction(projectId, {
          containerCode: String(values.containerCode),
          containerType: String(values.containerType) as ContainerInput["containerType"],
          tareWeight: String(values.tareWeight),
          maximumCapacity: String(values.maximumCapacity),
          serialNumber: String(values.serialNumber) || null,
          commissioningDate: String(values.commissioningDate) || null,
          ownerOrganisationId: String(values.ownerOrganisationId) || null,
          currentLocationId: String(values.currentLocationId) || null,
          notes: String(values.notes) || null,
        })
      }
    />
  );
}

/**
 * Retirement, not deletion.
 *
 * Refused by the service while the container still holds material, because a closed
 * container with a balance would drop out of the operational screens while still
 * counting toward the project total.
 */
export function RetireContainer({
  projectId,
  containerId,
  code,
  balance,
}: {
  projectId: string;
  containerId: string;
  code: string;
  balance: number;
}) {
  if (balance > 0) {
    return (
      <span className="text-[11px] text-muted-foreground">
        Holds material — empty it before retiring
      </span>
    );
  }

  return (
    <InlineAction
      label="Retire"
      variant="outline"
      confirm={{
        prompt: `Why is ${code} being retired? The reason stays on every historical movement that names it.`,
      }}
      onRun={(reason) => retireContainerAction(projectId, containerId, reason ?? "")}
    />
  );
}
