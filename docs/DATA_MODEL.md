# Data Model

**Status:** v1.0 — drives `src/db/schema/*`
**Database:** PostgreSQL 18

---

## 1. Non-negotiable rules

These come from plan §19 and §28 and are enforced at the **database** level wherever
Postgres can express them, because application-level discipline is not evidence.

| Rule | Mechanism |
|---|---|
| Stable identifiers | `uuid` primary keys, generated with `gen_random_uuid()` |
| Exact quantities — never floats | `numeric(14,3)`; `real`/`double precision` are banned |
| Units always explicit | every quantity column pairs with a `*_unit` column, default `kg` |
| Timezone-aware timestamps | `timestamptz` everywhere; `timestamp` is banned |
| Non-negative quantities | `CHECK (quantity >= 0)` |
| Methodology retained historically | `project.methodology_version` immutable once transactions exist |
| Posted movements immutable | revoked UPDATE/DELETE grants + trigger guard |
| No hard deletes of material records | `voided_at` / `void_reason`, never `DELETE` |
| Every transaction scoped to a project | `project_id NOT NULL` + FK on all transactional tables |

### Quantity precision

`numeric(14,3)` — three decimal places (grams) on masses up to 99,999,999,999.999 kg.
Field scales read to 0.01 kg and lab masses to 0.001 kg, so three places captures the
instrument without inviting false precision.

**All arithmetic happens in Postgres `numeric`.** Balances are computed with SQL `SUM`,
never by summing JavaScript numbers, because IEEE-754 cannot represent 0.1 exactly and a
ledger that drifts is worthless.

---

## 2. Entity relationship diagram

```mermaid
erDiagram
    ORGANISATION ||--o{ USER : employs
    ORGANISATION ||--o{ TECHNICIAN : employs
    ORGANISATION ||--o{ COLLECTION_POINT : operates
    ORGANISATION ||--o{ DESTRUCTION_FACILITY : operates

    PROJECT ||--o{ REPORTING_PERIOD : divided_into
    PROJECT ||--o{ PROJECT_MEMBER : grants_access
    PROJECT ||--o{ COLLECTION_POINT : covers
    PROJECT ||--o{ EQUIPMENT : registers
    PROJECT ||--o{ CONTAINER : registers
    PROJECT ||--o{ RECOVERY_EVENT : records
    PROJECT ||--o{ MATERIAL_EVENT : records
    PROJECT ||--o{ SAMPLE : records
    PROJECT ||--o{ SHIPMENT : records
    PROJECT ||--o{ DESTRUCTION_EVENT : records
    PROJECT ||--o{ EXCEPTION : raises

    USER ||--o{ PROJECT_MEMBER : has
    USER ||--o| TECHNICIAN : may_be

    COLLECTION_POINT ||--o{ EQUIPMENT : hosts
    EQUIPMENT ||--o{ RECOVERY_EVENT : source_of
    TECHNICIAN ||--o{ RECOVERY_EVENT : performs
    RECOVERY_EVENT ||--o| ATTESTATION : signed_with
    RECOVERY_EVENT ||--|| MATERIAL_EVENT : posts

    CONTAINER ||--o{ CONTAINER_WEIGHING : weighed_by
    CONTAINER ||--o{ MATERIAL_MOVEMENT : source
    CONTAINER ||--o{ MATERIAL_MOVEMENT : destination

    MATERIAL_EVENT ||--|{ MATERIAL_MOVEMENT : contains
    MATERIAL_EVENT ||--o{ CONTAINER_WEIGHING : may_record

    CONTAINER ||--o{ SAMPLE : sampled_from
    SAMPLE ||--o| LAB_ANALYSIS : analysed_by
    LAB_ANALYSIS ||--|{ LAB_COMPONENT : composed_of

    SHIPMENT ||--|{ SHIPMENT_LINE : contains
    CONTAINER ||--o{ SHIPMENT_LINE : shipped_as
    DESTRUCTION_FACILITY ||--o{ SHIPMENT : receives
    DESTRUCTION_FACILITY ||--o{ DESTRUCTION_EVENT : performs
    SHIPMENT ||--o| DESTRUCTION_EVENT : feeds
    LAB_ANALYSIS ||--o{ DESTRUCTION_EVENT : establishes_eligibility

    EVIDENCE_FILE }o--|| PROJECT : belongs_to
    AUDIT_EVENT }o--|| USER : performed_by
    EXCEPTION }o--o| USER : assigned_to
```

The polymorphic edges — `EVIDENCE_FILE → (entity_type, entity_id)` and
`AUDIT_EVENT → (entity_type, entity_id)` — are drawn only to `PROJECT` above because
Mermaid cannot express polymorphism. See §4.

---

## 3. The ledger: three tables, one job

This is the part the plan calls "the most important technical part of the MVP" (§7), so
it gets its own section.

```
MATERIAL_EVENT        the header: what happened, when, who, where
   └── MATERIAL_MOVEMENT   the lines: quantity from container A, to container B
   └── CONTAINER_WEIGHING  optional measurements taken during the event
```

**Why split the header from the lines.** A consolidation is *one* physical act that moves
mass out of four cylinders into one tank. Modelling it as four independent transfers loses
the fact that they were a single operation, and makes atomicity a convention rather than a
constraint. One event, many movement lines, committed together.

**A movement line is directional and nullable on both ends:**

| source_container_id | destination_container_id | Meaning |
|---|---|---|
| `NULL` | set | Material enters the system (recovery input) |
| set | set | Transfer between containers |
| set | `NULL` | Material leaves the system (loss, or destruction feed) |
| `NULL` | `NULL` | **Invalid** — rejected by `CHECK` |

That single shape covers recovery, receipt, transfer, consolidation, split, loss,
adjustment and destruction feed without a special case per operation.

**Balance is never stored.** It is:

```sql
SELECT COALESCE(SUM(
  CASE WHEN destination_container_id = $1 THEN quantity ELSE 0 END
  - CASE WHEN source_container_id = $1 THEN quantity ELSE 0 END
), 0)
FROM material_movement m
JOIN material_event e ON e.id = m.event_id
WHERE e.status = 'posted' AND e.voided_at IS NULL;
```

A materialised cache may be added later for performance, but it is derived data and must
be reconstructible from this query at any time (plan §7.1).

---

## 4. Tables

Types are Postgres. `→` denotes a foreign key. Every table has `created_at timestamptz
NOT NULL DEFAULT now()`; transactional tables also carry `created_by → user(id)`.

### 4.1 Identity & access

**`organisation`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| legal_name | text NOT NULL | |
| trading_name | text | |
| organisation_type | enum NOT NULL | proponent, collection_partner, aggregation_facility, laboratory, transporter, destruction_facility, verifier |
| registration_number | text | |
| country | text NOT NULL | ISO 3166-1 alpha-2 |
| address | text | |
| contact_name, contact_email | text | |
| status | enum NOT NULL | active, suspended, closed |

**`user`** — owned by Better Auth, extended with our columns.

| Column | Type | Notes |
|---|---|---|
| id | text PK | Better Auth identifier |
| name, email | text NOT NULL | email unique |
| email_verified | boolean | |
| image | text | |
| organisation_id | uuid → organisation | nullable for platform admins |
| status | enum NOT NULL | active, suspended |
| last_login_at | timestamptz | |

`session`, `account`, `verification` are Better Auth's own tables, unmodified.

**`project_member`** — the access grant. RBAC is per project, not global.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid → project NOT NULL | |
| user_id | text → user NOT NULL | |
| role | enum NOT NULL | admin, project_manager, technician, facility_operator, laboratory, destruction_facility, verifier |
| status | enum NOT NULL | active, revoked |
| | | UNIQUE (project_id, user_id) |

**`technician`** — separate from `user` because a technician may exist as a subject of
record without ever holding a login (plan §6.5).

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | text → user | nullable |
| organisation_id | uuid → organisation NOT NULL | |
| full_name | text NOT NULL | |
| technician_reference | text NOT NULL | unique per organisation |
| licence_reference | text | |
| licence_expiry | date | REQ-13 |
| phone, email | text | |
| status | enum NOT NULL | active, suspended |

### 4.2 Project & configuration

**`project`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_code | text NOT NULL UNIQUE | |
| project_name | text NOT NULL | |
| proponent_organisation_id | uuid → organisation NOT NULL | |
| methodology | text NOT NULL | |
| methodology_version | text NOT NULL | REQ-01, immutable once transactions exist |
| country | text NOT NULL | |
| start_date, end_date | date | |
| status | enum NOT NULL | draft, active, suspended, reporting, verification, closed |
| default_unit | text NOT NULL DEFAULT 'kg' | |
| reporting_timezone | text NOT NULL | IANA name |
| project_manager_id | text → user | |
| notes | text | |

**`project_config`** — every configurable rule, one row per project. Kept separate from
`project` so that changing a tolerance is an isolated, auditable write.

| Column | Type | Notes |
|---|---|---|
| project_id | uuid PK → project | |
| tolerance_receipt_kg | numeric(14,3) NOT NULL | REQ-34 |
| tolerance_transfer_kg | numeric(14,3) NOT NULL | REQ-38 |
| tolerance_shipment_percent | numeric(6,3) NOT NULL | REQ-62 |
| tolerance_composition_percent | numeric(6,3) NOT NULL | REQ-53 |
| require_equipment_photo | boolean NOT NULL | REQ-22 |
| require_nameplate_photo | boolean NOT NULL | REQ-11 |
| require_weighing_photo | boolean NOT NULL | policy Q7 |
| require_scale_calibration | boolean NOT NULL | policy Q6 |
| target_provenance_tier | text | policy Q10 |
| retention_years | integer | policy Q13 |

**`reporting_period`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid → project NOT NULL | |
| period_start, period_end | date NOT NULL | CHECK (end > start) |
| status | enum NOT NULL | open, under_review, locked, submitted, verified |
| locked_at | timestamptz | |
| locked_by | text → user | |
| | | EXCLUDE constraint: no overlapping periods per project |

**`refrigerant`** — master data, versioned by methodology.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| refrigerant_code | text NOT NULL | R134a, R22… |
| refrigerant_name | text NOT NULL | |
| category | enum NOT NULL | hfc, hcfc, cfc, blend |
| gwp | numeric(10,2) NOT NULL | |
| eligible | boolean NOT NULL | |
| methodology_version | text NOT NULL | |
| effective_from, effective_to | date | |
| | | UNIQUE (refrigerant_code, methodology_version) |

GWP is versioned rather than a constant: assessment-report revisions change GWP values,
and a destruction event must keep the value that applied when it was assessed.

### 4.3 Field data

**`collection_point`** — id, project_id, organisation_id, name, site_reference, address,
`latitude`/`longitude numeric(9,6)`, country, site_type, contact_person, status.

**`equipment`** — id, project_id, collection_point_id, equipment_reference,
equipment_type, manufacturer, model, serial_number, `nameplate_refrigerant_id →
refrigerant`, `nameplate_charge numeric(14,3)`, charge_unit, operational_status,
service_or_decommission, service_reason, created_by.
Index on `(project_id, serial_number)` — a duplicate serial is flagged, not blocked, since
manufacturers do reuse serials across product lines.

**`container`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid → project NOT NULL | |
| container_code | text NOT NULL | UNIQUE (project_id, container_code) |
| qr_token | text NOT NULL UNIQUE | opaque; the QR encodes only this (plan §21) |
| owner_organisation_id | uuid → organisation | |
| container_type | enum NOT NULL | recovery_cylinder, transport_cylinder, storage_cylinder, drum, aggregation_tank, destruction_feed |
| serial_number | text | |
| tare_weight | numeric(14,3) NOT NULL | CHECK > 0 |
| tare_weight_unit | text NOT NULL DEFAULT 'kg' | |
| maximum_capacity | numeric(14,3) NOT NULL | CHECK > 0 |
| capacity_unit | text NOT NULL DEFAULT 'kg' | |
| current_location_id | uuid → collection_point | denormalised convenience, not accounting |
| current_holder_org_id | uuid → organisation | |
| status | enum NOT NULL | empty, in_use, in_transfer, stored, in_transit, sampled, dispatched, at_destruction, closed, damaged |
| commissioning_date, last_inspection_date | date | |

`current_location_id`/`status` are **presentation caches**. They must never be read when
computing balances or lineage.

**`recovery_event`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| recovery_reference | text NOT NULL | UNIQUE (project_id, recovery_reference) |
| project_id, reporting_period_id | uuid NOT NULL | |
| equipment_id, collection_point_id, technician_id | uuid NOT NULL | |
| recovery_started_at, recovery_completed_at | timestamptz NOT NULL | REQ-15 |
| latitude, longitude | numeric(9,6) | REQ-14 |
| refrigerant_id | uuid → refrigerant | declared, pre-lab |
| quantity_recovered | numeric(14,3) NOT NULL | CHECK > 0 |
| quantity_unit | text NOT NULL DEFAULT 'kg' | |
| destination_container_id | uuid → container NOT NULL | |
| activity | enum NOT NULL | service, decommissioning |
| service_reason | text | |
| reuse_confirmation | boolean NOT NULL | REQ-18 |
| existing_incentive_confirmation | boolean | REQ-19 |
| provenance_tier | text | REQ-21 |
| status | enum NOT NULL | draft, submitted, under_review, accepted, rejected, corrected, voided |
| submitted_at, submitted_by | | |
| material_event_id | uuid → material_event | set when posted to the ledger |
| voided_at, void_reason | | REQ-74 |

A recovery is a **claim**; the ledger entry is created only when it reaches `accepted`.
That is why `material_event_id` is nullable.

**`attestation`** — id, recovery_event_id, attestation_type, attestation_version,
declaration_text_version, signed_by, signed_at, signature_data, evidence_file_id.

### 4.4 The ledger

**`material_event`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| event_reference | text NOT NULL | UNIQUE (project_id, event_reference) |
| project_id, reporting_period_id | uuid NOT NULL | |
| event_type | enum NOT NULL | recovery_input, receipt, weigh, transfer, consolidation, split, relocation, sample_withdrawal, leakage, adjustment, dispatch, receipt_at_destruction, destruction_feed, correction |
| occurred_at | timestamptz NOT NULL | |
| location_id | uuid → collection_point | |
| performed_by | text → user NOT NULL | |
| operator_name | text | free-text for external operators |
| source_reference | text | |
| notes | text | |
| status | enum NOT NULL | draft, posted, voided |
| posted_at | timestamptz | |
| voided_at, voided_by, void_reason | | corrections are new events (REQ-40) |
| reverses_event_id | uuid → material_event | set on a compensating entry |

**`material_movement`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| event_id | uuid → material_event NOT NULL | ON DELETE RESTRICT |
| line_number | integer NOT NULL | UNIQUE (event_id, line_number) |
| source_container_id | uuid → container | nullable |
| destination_container_id | uuid → container | nullable |
| quantity | numeric(14,3) NOT NULL | CHECK (quantity >= 0) |
| unit | text NOT NULL DEFAULT 'kg' | |
| loss_quantity | numeric(14,3) NOT NULL DEFAULT 0 | CHECK >= 0 |
| loss_reason | text | |
| refrigerant_id | uuid → refrigerant | declared composition where known |

Constraints:

```sql
CHECK (source_container_id IS NOT NULL OR destination_container_id IS NOT NULL)
CHECK (source_container_id IS DISTINCT FROM destination_container_id)  -- REQ-36
```

**`container_weighing`** — id, container_id, event_id, `gross_weight`, `tare_weight`,
`calculated_net_weight` (all `numeric(14,3)`), weight_unit, scale_reference,
scale_calibration_reference, measured_at, measured_by, evidence_file_id.
`CHECK (calculated_net_weight = gross_weight - tare_weight)` — REQ-33.

### 4.5 Composition, shipment, destruction

**`sample`** — id, sample_reference, project_id, source_container_id, sample_quantity,
sampled_at, sampled_by, laboratory_organisation_id, sampling_method, seal_reference,
status (`created, collected, in_transit, at_lab, analysed, accepted, rejected`).

**`lab_analysis`** — id, sample_id, laboratory_organisation_id, laboratory_report_number,
analysis_date, analysis_method, accreditation_status, `effective_gwp numeric(10,2)`,
moisture_result, residue_result, `eligible_mass_percent numeric(6,3)`, result_status,
deviations, report_file_id, `version integer`, `supersedes_id → lab_analysis` (REQ-58).

**`lab_component`** — id, lab_analysis_id, refrigerant_id, `concentration_percent
numeric(6,3)`. `CHECK (concentration_percent BETWEEN 0 AND 100)`.
Σ per analysis validated in the service layer against
`project_config.tolerance_composition_percent` (REQ-53).

**`shipment`** — id, shipment_reference, project_id, origin_organisation_id,
destination_facility_id, transporter_organisation_id, dispatch_date, receipt_date, status,
transport_document_reference, vehicle_reference, notes.

**`shipment_line`** — id, shipment_id, container_id, dispatch_gross/net,
received_gross/net (`numeric(14,3)`), discrepancy generated column.

**`destruction_facility`** — id, organisation_id, facility_name, address, country,
permit_reference, permit_expiry, destruction_technology, `dre numeric(7,4)`,
validation_status, validation_date, status.

**`destruction_event`** — id, destruction_reference, project_id, reporting_period_id,
destruction_facility_id, shipment_id, lab_analysis_id, destruction_date, batch_reference,
`feed_quantity`, `eligible_quantity`, `destroyed_quantity`, `residual_quantity`,
`destruction_efficiency`, certificate_reference, status, approved_by, locked_at.

```sql
CHECK (destroyed_quantity <= eligible_quantity)   -- REQ-65
CHECK (eligible_quantity  <= feed_quantity)
```

### 4.6 Cross-cutting

**`evidence_file`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid NOT NULL | |
| entity_type | text NOT NULL | polymorphic target |
| entity_id | uuid NOT NULL | |
| document_type | enum NOT NULL | equipment_photo, nameplate_photo, recovery_photo, attestation, weight_ticket, calibration_certificate, transport_document, lab_report, lab_accreditation, facility_permit, facility_validation, destruction_certificate, exception_evidence, other |
| filename | text NOT NULL | |
| storage_key | text NOT NULL UNIQUE | |
| mime_type | text NOT NULL | |
| file_size | bigint NOT NULL | |
| checksum_sha256 | text NOT NULL | REQ-72 |
| uploaded_by, uploaded_at | | |
| version | integer NOT NULL DEFAULT 1 | |
| supersedes_id | uuid → evidence_file | REQ-73 |
| status | enum NOT NULL | active, superseded, quarantined |

`(entity_type, entity_id)` is indexed. It is intentionally *not* a foreign key —
evidence attaches to a dozen entity types, and the alternative (a nullable FK column per
type) is worse. Referential integrity is asserted by a test, not by the database.

**`exception`** — id, project_id, exception_reference, exception_type, severity
(`informational, warning, material, blocking`), affected_entity_type/id, description,
detected_at, assigned_to, resolution_type, resolution_note, resolved_at, resolved_by,
status.

**`audit_event`** — append-only.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid | nullable for platform-level actions |
| occurred_at | timestamptz NOT NULL DEFAULT now() | |
| actor_user_id | text → user | null for system actions |
| actor_label | text NOT NULL | preserved even if the user is later removed |
| action | text NOT NULL | `recovery.accept`, `movement.post`, `period.lock`… |
| entity_type, entity_id | text/uuid NOT NULL | |
| previous_value | jsonb | REQ-70 |
| new_value | jsonb | |
| reason | text | |
| ip_address | inet | |
| user_agent | text | |

No `UPDATE`/`DELETE` grant on this table for the application role.

---

## 5. Enforcement summary

What the database guarantees on its own, with no application cooperation:

- quantities are exact decimals and non-negative;
- a movement line always touches at least one container, and never the same one twice;
- destroyed ≤ eligible ≤ feed;
- net weight equals gross minus tare;
- reporting periods do not overlap within a project;
- container codes are unique per project and QR tokens globally unique;
- every transactional row names a project;
- audit rows cannot be updated or deleted by the application role.

What must be enforced in the service layer, and therefore needs tests:

- a transfer cannot exceed the source's balance **at that moment** (requires aggregation,
  so it runs inside the posting transaction under `SERIALIZABLE`);
- inputs = outputs + loss within the project's tolerance;
- composition sums to ~100%;
- required evidence present before a status transition;
- role permission for the attempted action;
- writes rejected against a locked period.
