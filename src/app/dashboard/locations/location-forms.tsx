"use client";

import {
  CreateForm,
  InlineAction,
  type FormValues,
} from "@/components/dashboard/admin-form";
import {
  createCollectionPointAction,
  createEquipmentAction,
  createTechnicianAction,
  setCollectionPointStatusAction,
  setTechnicianStatusAction,
} from "../admin-actions";

type Option = { id: string; name: string };

export function SiteForm({
  projectId,
  organisations,
  canCreate,
}: {
  projectId: string;
  organisations: Option[];
  canCreate: boolean;
}) {
  return (
    <CreateForm
      title="New collection point"
      buttonLabel="New site"
      submitLabel="Add site"
      disabled={!canCreate}
      disabledReason="Your role cannot configure this project."
      fields={[
        { kind: "text", name: "name", label: "Site name", required: true, wide: true },
        {
          kind: "text",
          name: "siteReference",
          label: "Site reference",
          required: true,
          mono: true,
          hint: "Unique within this project.",
        },
        {
          kind: "select",
          name: "organisationId",
          label: "Operated by",
          options: organisations.map((o) => ({ value: o.id, label: o.name })),
        },
        { kind: "text", name: "siteType", label: "Site type", placeholder: "Commercial office" },
        { kind: "text", name: "country", label: "Country", placeholder: "AE" },
        { kind: "text", name: "contactPerson", label: "Contact person" },
        {
          kind: "text",
          name: "latitude",
          label: "Latitude",
          mono: true,
          hint: "Decimal degrees. Recorded so a recovery's GPS can be checked against the site.",
        },
        { kind: "text", name: "longitude", label: "Longitude", mono: true },
        { kind: "textarea", name: "address", label: "Address", wide: true },
      ]}
      onSubmit={(values: FormValues) =>
        createCollectionPointAction(projectId, {
          name: String(values.name),
          siteReference: String(values.siteReference),
          organisationId: String(values.organisationId) || null,
          siteType: String(values.siteType) || null,
          country: String(values.country) || null,
          contactPerson: String(values.contactPerson) || null,
          latitude: String(values.latitude) || null,
          longitude: String(values.longitude) || null,
          address: String(values.address) || null,
        })
      }
    />
  );
}

export function SiteStatus({
  projectId,
  id,
  status,
  recoveryCount,
}: {
  projectId: string;
  id: string;
  status: string;
  recoveryCount: number;
}) {
  if (status === "active") {
    return (
      <InlineAction
        label="Close site"
        variant="outline"
        confirm={
          recoveryCount > 0
            ? {
                prompt: `${recoveryCount} recoveries were made at this site. Closing it stops new ones without altering any already recorded. Why?`,
              }
            : undefined
        }
        onRun={() => setCollectionPointStatusAction(projectId, id, "closed")}
      />
    );
  }

  return (
    <InlineAction
      label="Reopen"
      variant="outline"
      onRun={() => setCollectionPointStatusAction(projectId, id, "active")}
    />
  );
}

export function EquipmentForm({
  projectId,
  sites,
  refrigerants,
  canCreate,
}: {
  projectId: string;
  sites: Option[];
  refrigerants: { id: string; code: string; methodologyVersion: string }[];
  canCreate: boolean;
}) {
  return (
    <CreateForm
      title="New equipment"
      buttonLabel="New equipment"
      submitLabel="Add equipment"
      disabled={!canCreate}
      disabledReason="Your role cannot configure this project."
      fields={[
        {
          kind: "select",
          name: "collectionPointId",
          label: "Site",
          required: true,
          wide: true,
          options: sites.map((s) => ({ value: s.id, label: s.name })),
          emptyMessage: "Add a collection point first — equipment lives at one.",
        },
        {
          kind: "text",
          name: "equipmentReference",
          label: "Equipment reference",
          required: true,
          mono: true,
        },
        {
          kind: "text",
          name: "equipmentType",
          label: "Type",
          required: true,
          placeholder: "Centrifugal chiller",
        },
        { kind: "text", name: "manufacturer", label: "Manufacturer" },
        { kind: "text", name: "model", label: "Model" },
        {
          kind: "text",
          name: "serialNumber",
          label: "Serial number",
          mono: true,
          hint: "Duplicates are allowed — manufacturers reuse serials across product lines.",
        },
        {
          kind: "select",
          name: "nameplateRefrigerantId",
          label: "Nameplate refrigerant",
          options: refrigerants.map((r) => ({
            value: r.id,
            label: r.code,
            detail: r.methodologyVersion,
          })),
        },
        {
          kind: "number",
          name: "nameplateCharge",
          label: "Nameplate charge (kg)",
          hint: "What the plate says it holds. Compared against what is actually recovered.",
        },
        { kind: "text", name: "operationalStatus", label: "Operational status" },
      ]}
      onSubmit={(values: FormValues) =>
        createEquipmentAction(projectId, {
          collectionPointId: String(values.collectionPointId),
          equipmentReference: String(values.equipmentReference),
          equipmentType: String(values.equipmentType),
          manufacturer: String(values.manufacturer) || null,
          model: String(values.model) || null,
          serialNumber: String(values.serialNumber) || null,
          nameplateRefrigerantId: String(values.nameplateRefrigerantId) || null,
          nameplateCharge: String(values.nameplateCharge) || null,
          operationalStatus: String(values.operationalStatus) || null,
        })
      }
    />
  );
}

export function TechnicianForm({
  projectId,
  organisations,
  canCreate,
}: {
  projectId: string;
  organisations: Option[];
  canCreate: boolean;
}) {
  return (
    <CreateForm
      title="New technician"
      buttonLabel="New technician"
      submitLabel="Add technician"
      disabled={!canCreate}
      disabledReason="Your role cannot configure this project."
      fields={[
        { kind: "text", name: "fullName", label: "Full name", required: true },
        {
          kind: "text",
          name: "technicianReference",
          label: "Reference",
          required: true,
          mono: true,
        },
        {
          kind: "select",
          name: "organisationId",
          label: "Employer",
          required: true,
          wide: true,
          options: organisations.map((o) => ({ value: o.id, label: o.name })),
        },
        { kind: "text", name: "licenceReference", label: "Licence reference", mono: true },
        {
          kind: "date",
          name: "licenceExpiry",
          label: "Licence expiry",
          hint: "Checked against the date of each recovery, not against today — a licence that lapses later does not invalidate earlier work.",
        },
        { kind: "email", name: "email", label: "Email" },
        { kind: "text", name: "phone", label: "Phone" },
      ]}
      note="A technician is a subject of record, not necessarily an account holder: a third-party engineer who never signs in must still be named on the events they performed."
      onSubmit={(values: FormValues) =>
        createTechnicianAction(projectId, {
          organisationId: String(values.organisationId),
          fullName: String(values.fullName),
          technicianReference: String(values.technicianReference),
          licenceReference: String(values.licenceReference) || null,
          licenceExpiry: String(values.licenceExpiry) || null,
          email: String(values.email) || null,
          phone: String(values.phone) || null,
        })
      }
    />
  );
}

export function TechnicianStatus({
  projectId,
  technicianId,
  status,
  recoveryCount,
}: {
  projectId: string;
  technicianId: string;
  status: string;
  recoveryCount: number;
}) {
  if (status === "active") {
    return (
      <InlineAction
        label="Suspend"
        variant="outline"
        confirm={
          recoveryCount > 0
            ? {
                prompt: `${recoveryCount} recoveries name this technician. Suspending stops future ones; work already recorded keeps the eligibility that applied on its date. Why?`,
              }
            : undefined
        }
        onRun={() => setTechnicianStatusAction(projectId, technicianId, "suspended")}
      />
    );
  }

  return (
    <InlineAction
      label="Reinstate"
      variant="outline"
      onRun={() => setTechnicianStatusAction(projectId, technicianId, "active")}
    />
  );
}
