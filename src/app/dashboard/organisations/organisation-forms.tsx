"use client";

import {
  CreateForm,
  InlineAction,
  type FormValues,
} from "@/components/dashboard/admin-form";
import { createOrganisationAction, updateOrganisationAction } from "../admin-actions";
import type { OrganisationType } from "@/server/admin";

const TYPES: { value: OrganisationType; label: string; detail: string }[] = [
  { value: "proponent", label: "Proponent", detail: "accountable for the project" },
  { value: "collection_partner", label: "Collection partner", detail: "recovers material" },
  { value: "aggregation_facility", label: "Aggregation facility", detail: "consolidates" },
  { value: "laboratory", label: "Laboratory", detail: "analyses samples" },
  { value: "transporter", label: "Transporter", detail: "moves shipments" },
  { value: "destruction_facility", label: "Destruction facility", detail: "destroys" },
  { value: "verifier", label: "Verifier", detail: "reviews the record" },
];

export function OrganisationForm({ canCreate }: { canCreate: boolean }) {
  return (
    <CreateForm
      title="New organisation"
      buttonLabel="New organisation"
      submitLabel="Create organisation"
      disabled={!canCreate}
      disabledReason="Your account is not active."
      fields={[
        {
          kind: "text",
          name: "legalName",
          label: "Legal name",
          required: true,
          wide: true,
          hint: "As it appears on the paperwork — this is the name that reaches a report.",
        },
        { kind: "text", name: "tradingName", label: "Trading name" },
        {
          kind: "select",
          name: "organisationType",
          label: "Type",
          required: true,
          options: TYPES.map((t) => ({ value: t.value, label: t.label, detail: t.detail })),
        },
        { kind: "text", name: "country", label: "Country", required: true, placeholder: "AE" },
        { kind: "text", name: "registrationNumber", label: "Registration number", mono: true },
        { kind: "text", name: "contactName", label: "Contact name" },
        { kind: "email", name: "contactEmail", label: "Contact email" },
        { kind: "textarea", name: "address", label: "Address", wide: true },
      ]}
      note="An organisation is shared across projects — a laboratory added here can be selected on any of them."
      onSubmit={(values: FormValues) =>
        createOrganisationAction({
          legalName: String(values.legalName),
          tradingName: String(values.tradingName) || null,
          organisationType: String(values.organisationType) as OrganisationType,
          country: String(values.country),
          registrationNumber: String(values.registrationNumber) || null,
          contactName: String(values.contactName) || null,
          contactEmail: String(values.contactEmail) || null,
          address: String(values.address) || null,
        })
      }
    />
  );
}

/**
 * Suspend or restore.
 *
 * There is no delete: an organisation named on a two-year-old destruction certificate
 * has to stay readable (REQ-74). Suspending removes it from selection lists without
 * touching anything that already points at it.
 */
export function OrganisationStatus({
  organisationId,
  status,
  usage,
}: {
  organisationId: string;
  status: string;
  usage: number;
}) {
  if (status === "active") {
    return (
      <InlineAction
        label="Suspend"
        variant="outline"
        confirm={
          usage > 0
            ? {
                prompt: `This organisation is referenced by ${usage} records. Suspending hides it from selection but changes nothing already recorded. Why?`,
              }
            : undefined
        }
        onRun={() => updateOrganisationAction(organisationId, { status: "suspended" })}
      />
    );
  }

  return (
    <InlineAction
      label="Restore"
      variant="outline"
      onRun={() => updateOrganisationAction(organisationId, { status: "active" })}
    />
  );
}
