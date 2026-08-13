"use client";

import { CreateForm, type FormValues } from "@/components/dashboard/admin-form";
import { createProjectAction } from "../admin-actions";

export type OrganisationOption = { id: string; name: string; organisationType: string };

/**
 * Project creation.
 *
 * The methodology fields carry a warning rather than a placeholder, because they are
 * the one thing on this form that cannot be corrected later: once material is posted,
 * the methodology version is part of what every quantity was assessed under.
 */
export function CreateProjectForm({
  organisations,
  canCreate,
}: {
  organisations: OrganisationOption[];
  canCreate: boolean;
}) {
  const proponents = organisations.filter((o) => o.organisationType === "proponent");

  return (
    <CreateForm
      title="New project"
      buttonLabel="New project"
      submitLabel="Create project"
      disabled={!canCreate}
      disabledReason="Your account is not active, so it cannot create projects."
      fields={[
        {
          kind: "text",
          name: "projectCode",
          label: "Project code",
          placeholder: "UAE-RFG-001",
          hint: "Appears in every reference this project generates. Letters, digits and hyphens.",
          required: true,
          mono: true,
        },
        {
          kind: "text",
          name: "projectName",
          label: "Project name",
          placeholder: "UAE Refrigerant Recovery Pilot",
          required: true,
        },
        {
          kind: "select",
          name: "proponentOrganisationId",
          label: "Proponent organisation",
          required: true,
          wide: true,
          options: proponents.map((o) => ({ value: o.id, label: o.name })),
          emptyMessage:
            "No proponent organisation exists yet. Create one on the Organisations screen first — a project cannot exist without the body accountable for it.",
        },
        {
          kind: "text",
          name: "methodology",
          label: "Methodology",
          placeholder: "Isometric HFC & ODS Destruction",
          required: true,
        },
        {
          kind: "text",
          name: "methodologyVersion",
          label: "Methodology version",
          placeholder: "1.0",
          required: true,
          mono: true,
        },
        {
          kind: "text",
          name: "country",
          label: "Country",
          placeholder: "AE",
          required: true,
        },
        { kind: "text", name: "reportingTimezone", label: "Reporting timezone", placeholder: "UTC" },
        { kind: "date", name: "startDate", label: "Start date" },
        { kind: "date", name: "endDate", label: "End date" },
        { kind: "textarea", name: "notes", label: "Notes", wide: true },
      ]}
      note={
        <>
          The methodology and its version decide which GWP figures and eligibility rules
          apply. Once any recovery or movement is recorded they become{" "}
          <strong>permanent</strong> — a different methodology means a different project.
          Creating this also creates its configuration with default tolerances, and makes
          you its administrator.
        </>
      }
      onSubmit={(values: FormValues) =>
        createProjectAction({
          projectCode: String(values.projectCode),
          projectName: String(values.projectName),
          proponentOrganisationId: String(values.proponentOrganisationId),
          methodology: String(values.methodology),
          methodologyVersion: String(values.methodologyVersion),
          country: String(values.country),
          reportingTimezone: String(values.reportingTimezone) || null,
          startDate: String(values.startDate) || null,
          endDate: String(values.endDate) || null,
          notes: String(values.notes) || null,
        })
      }
    />
  );
}
