# Refrigerant MRV Platform
## Complete MVP Product & Development Plan

**Document status:** MVP Build Plan  
**Version:** 1.0  
**Date:** 13 August 2026  
**Primary methodology target:** Isometric HFC and ODS Recovery and Destruction Protocol v1.0  
**Reference systems:** Recoolit MRV approach; Veriflux traceability architecture  
**Purpose:** Build a production-capable MVP that records refrigerant recovery, maintains end-to-end chain of custody, reconciles mass balance, captures verification evidence, and supports audit-ready reporting.

---

# 1. Executive Summary

The objective is to build a mobile-first MRV and chain-of-custody platform for refrigerant recovery and destruction projects.

The platform must provide verifiable traceability of refrigerant from its physical source through recovery, storage, consolidation, sampling, transportation and destruction.

The core traceability path is:

```text
Source Equipment
    ↓
Recovery Event
    ↓
Cylinder / Container
    ↓
Receipt / Storage
    ↓
Transfer / Consolidation / Split
    ↓
Sample / Refrigerant Analysis
    ↓
Shipment
    ↓
Destruction Facility
    ↓
Destruction Event
    ↓
Verified Project Reporting
```

The primary design objective is not simply to digitize forms.

The system must operate as a reliable **system of record** capable of demonstrating:

1. Where refrigerant originated.
2. Who recovered it.
3. When and where recovery occurred.
4. Which equipment it came from.
5. Which physical container received it.
6. Every subsequent movement or transfer.
7. Whether quantities reconcile throughout the chain.
8. How refrigerant composition was determined.
9. Where and when destruction occurred.
10. What evidence supports each material event.
11. Whether records were altered and by whom.
12. Whether the complete dataset is ready for verification.

The MVP should be built specifically around the Isometric workflow rather than cloning an existing commercial product.

---

# 2. MVP Objective

The MVP must support one complete real-world project from refrigerant recovery through destruction and verification export.

A successful MVP should allow the following scenario:

```text
1. Administrator creates a project.
2. Collection partner and technicians are registered.
3. Collection location and source equipment are recorded.
4. Technician scans an empty QR-coded cylinder.
5. Technician performs a recovery.
6. Recovery data, photos, location and attestation are captured.
7. Cylinder arrives at an aggregation facility.
8. Facility operator weighs and accepts the cylinder.
9. Several cylinders are transferred into a larger tank.
10. System maintains exact source-to-destination lineage.
11. Tank is sampled.
12. Laboratory result is attached.
13. Tank is dispatched to an approved destruction facility.
14. Destruction facility records receipt.
15. Destruction event and certificate are recorded.
16. System reconciles all mass movements.
17. Exceptions are resolved.
18. Project manager locks the reporting batch.
19. Auditor can trace the destroyed quantity back to each recovery event.
20. System generates an audit-ready evidence package/export.
```

---

# 3. MVP Design Principles

## 3.1 System of Record

The platform database must be the authoritative operational record.

Critical quantities, custody events and verification records must not depend on spreadsheets or external manual reconciliation.

## 3.2 Event-Based Accounting

Physical refrigerant movements must be recorded as immutable or controlled transaction events.

Do not update a container's quantity directly as the primary accounting mechanism.

Container balances should be calculated from recorded events.

## 3.3 Full Lineage

Every quantity entering a destruction batch must be traceable backwards to its contributing recovery events.

The system must support:

- many recoveries into one cylinder;
- one cylinder into another container;
- multiple cylinders consolidated into one tank;
- one tank split into several containers;
- multiple transfer stages;
- partial transfers;
- losses;
- sampling;
- final destruction.

## 3.4 Evidence by Design

Evidence should be attached to the underlying event when the event occurs.

Examples:

- recovery photographs;
- equipment nameplate photograph;
- technician attestation;
- weighing record;
- transport document;
- laboratory report;
- destruction certificate.

## 3.5 Auditability

Material transactions should never disappear silently.

Corrections must retain:

- original value;
- corrected value;
- who made the correction;
- when;
- reason;
- approval if applicable.

## 3.6 Mobile First for Field Operations

Technicians should be able to perform recovery workflows from a phone with minimal typing.

## 3.7 Compliance Rules Must Be Configurable

Rules should not be permanently hard-coded where they could change between protocol versions, countries or project methodologies.

Examples:

- required evidence;
- allowed refrigerants;
- tolerance thresholds;
- provenance tiers;
- required declarations;
- reporting period length.

---

# 4. MVP Scope

## 4.1 In Scope

The MVP includes:

- authentication;
- organisations;
- projects;
- users and roles;
- technicians;
- collection points;
- source equipment;
- recovery events;
- QR-coded containers;
- container inventory;
- receiving;
- weighing;
- transfers;
- consolidation;
- splitting;
- container lineage;
- custody tracking;
- storage locations;
- sampling;
- laboratory results;
- shipments;
- destruction facilities;
- destruction events;
- evidence storage;
- attestations;
- mass balance;
- discrepancy detection;
- exception workflows;
- reporting periods;
- project readiness checks;
- audit logs;
- verifier read-only access;
- CSV/XLSX exports;
- evidence package export;
- operational dashboard.

## 4.2 Explicitly Out of Scope for MVP

Do not delay MVP for:

- carbon credit issuance;
- registry issuance automation;
- Isometric API integration unless an official integration is available and required;
- IoT weighing-scale integration;
- Bluetooth scale integration;
- handheld refrigerant analyser API integrations;
- automatic payment processing;
- accounting integration;
- blockchain;
- cryptographic public ledger;
- AI decision-making;
- automatic credit sale;
- customer marketplace;
- native iOS/Android applications;
- complex route optimization;
- sophisticated carbon-credit portfolio management;
- multi-methodology carbon platform.

The architecture should allow these later without requiring a redesign of the core ledger.

---

# 5. User Roles

## 5.1 System Administrator

Can:

- configure organisation;
- manage users;
- create projects;
- create master data;
- manage protocol configuration;
- configure facilities;
- configure refrigerants;
- configure tolerances;
- correct records through controlled workflows;
- access audit logs.

Cannot silently alter completed physical transactions.

## 5.2 Project Manager

Can:

- manage project;
- assign project participants;
- review recovery records;
- review exceptions;
- approve corrections;
- review reporting periods;
- generate exports;
- close/lock reporting batches.

## 5.3 Field Technician

Can:

- view assigned locations;
- register source equipment;
- scan containers;
- create recovery events;
- capture location;
- capture photographs;
- complete attestations;
- submit recovery.

Cannot:

- alter accepted warehouse weights;
- change completed destruction records;
- modify other technicians' locked records.

## 5.4 Facility Operator

Can:

- receive containers;
- inspect containers;
- record weighing;
- transfer refrigerant;
- consolidate;
- split;
- move containers between internal locations;
- report leakage/loss;
- prepare shipments.

## 5.5 Laboratory / QA User

Can:

- register samples;
- enter composition results;
- upload laboratory reports;
- add QA/QC documentation.

## 5.6 Destruction Facility User

Optional for MVP.

Can:

- confirm shipment receipt;
- record received quantities;
- record destruction event;
- upload destruction evidence.

If external user access is not practical in MVP, internal project staff may enter destruction records with uploaded third-party evidence.

## 5.7 Auditor / Verifier

Read only.

Can:

- view project;
- view complete chain of custody;
- inspect recovery evidence;
- inspect weights;
- inspect laboratory results;
- inspect destruction evidence;
- inspect audit history;
- export verification data.

---

# 6. Core Domain Model

The following entities are required.

## 6.1 Organisation

Fields:

- id
- legal_name
- trading_name
- organisation_type
- registration_number
- country
- address
- contact_name
- contact_email
- status
- created_at
- created_by

Organisation types:

- project proponent;
- collection partner;
- service company;
- aggregation facility operator;
- laboratory;
- transporter;
- destruction facility;
- verifier.

## 6.2 Project

Fields:

- id
- project_code
- project_name
- project_proponent
- methodology
- methodology_version
- country
- project_start_date
- project_end_date
- status
- default_unit
- reporting_timezone
- project_manager
- notes

Statuses:

- Draft
- Active
- Suspended
- Reporting
- Verification
- Closed

## 6.3 Reporting Period

Fields:

- id
- project_id
- period_start
- period_end
- status
- locked_at
- locked_by

Statuses:

- Open
- Under Review
- Locked
- Submitted
- Verified

## 6.4 User

Fields:

- id
- name
- email
- organisation_id
- role
- status
- last_login
- MFA status if implemented

## 6.5 Technician

Fields:

- id
- user_id if applicable
- organisation_id
- full_name
- technician_reference
- licence_or_certification
- licence_expiry
- phone
- email
- status

## 6.6 Collection Point

Fields:

- id
- project_id
- organisation_id
- name
- site_reference
- address
- latitude
- longitude
- country
- site_type
- contact_person
- status

## 6.7 Equipment

Fields:

- id
- project_id
- collection_point_id
- equipment_reference
- equipment_type
- manufacturer
- model
- serial_number
- nameplate_refrigerant
- nameplate_charge
- charge_unit
- operational_status
- servicing_or_decommissioning
- service_reason
- created_by
- created_at

Evidence:

- equipment photo;
- nameplate photo;
- site photo where required.

## 6.8 Refrigerant

Master data:

- id
- refrigerant_code
- refrigerant_name
- category
- GWP
- eligible_flag
- active_flag
- effective_from
- effective_to
- methodology_version

Do not rely on free text for refrigerant identity once composition is known.

## 6.9 Container

Fields:

- id
- container_code
- qr_code
- organisation_id
- container_type
- serial_number
- tare_weight
- tare_weight_unit
- maximum_capacity
- capacity_unit
- current_location
- status
- ownership
- commissioning_date
- last_inspection_date
- notes

Container types:

- recovery cylinder;
- transport cylinder;
- storage cylinder;
- drum;
- aggregation tank;
- destruction feed container.

## 6.10 Recovery Event

Fields:

- id
- recovery_reference
- project_id
- reporting_period_id
- equipment_id
- collection_point_id
- technician_id
- recovery_started_at
- recovery_completed_at
- latitude
- longitude
- refrigerant_declared
- quantity_recovered
- quantity_unit
- destination_container_id
- service_or_decommission
- service_reason
- reuse_confirmation
- existing_incentive_confirmation
- provenance_tier
- submitted_at
- submitted_by
- status

Statuses:

- Draft
- Submitted
- Under Review
- Accepted
- Rejected
- Corrected
- Voided

## 6.11 Attestation

Fields:

- id
- recovery_event_id
- attestation_type
- attestation_version
- declaration_text_version
- signed_by
- signed_at
- signature_data or acceptance record
- evidence_file_id

## 6.12 Container Event

This is the central physical inventory ledger.

Recommended generic structure:

- id
- event_type
- project_id
- timestamp
- location_id
- performed_by
- source_reference
- notes
- status

Supported event types:

- container_created;
- recovery_input;
- receipt;
- weigh;
- transfer;
- consolidation;
- split;
- relocation;
- sample_withdrawal;
- leakage;
- adjustment;
- dispatch;
- receipt_at_destruction;
- destruction;
- void/correction.

## 6.13 Material Movement

Store actual quantity movements separately from event headers.

Fields:

- id
- event_id
- source_container_id nullable
- destination_container_id nullable
- refrigerant_or_batch_reference
- quantity
- unit
- loss_quantity
- reason
- timestamp

This permits multiple source and destination lines under one transfer event.

Example:

```text
Transfer Event T100

FROM C001: 7.2 kg
FROM C002: 8.1 kg
FROM C003: 5.4 kg

TO TANK001: 20.5 kg

Recorded handling loss: 0.2 kg
```

## 6.14 Container Weighing

Fields:

- id
- container_id
- event_id
- gross_weight
- tare_weight
- calculated_net_weight
- weight_unit
- scale_reference
- scale_calibration_reference
- measured_at
- measured_by
- evidence_file_id

## 6.15 Sample

Fields:

- id
- sample_reference
- project_id
- source_container_id
- source_batch_reference
- sample_quantity
- sampled_at
- sampled_by
- organisation_id
- sampling_method
- seal_reference
- status

## 6.16 Lab Analysis

Fields:

- id
- sample_id
- laboratory_id
- laboratory_report_number
- analysis_date
- analysis_method
- accreditation_status
- refrigerant_species
- concentration_percentage
- effective_gwp
- moisture_result
- residue_result
- eligible_hfc_mass
- result_status
- deviations
- report_file_id

Support multiple composition lines for mixed refrigerants.

## 6.17 Shipment

Fields:

- id
- shipment_reference
- project_id
- origin_facility
- destination_facility
- transporter
- dispatch_date
- receipt_date
- status
- transport_document_reference
- vehicle_reference
- notes

Shipment lines:

- container_id
- dispatch_gross_weight
- dispatch_net_weight
- received_gross_weight
- received_net_weight
- discrepancy

## 6.18 Destruction Facility

Fields:

- id
- organisation_id
- facility_name
- address
- country
- permit_reference
- permit_expiry
- destruction_technology
- DRE
- validation_status
- validation_date
- supporting_documents
- status

## 6.19 Destruction Event

Fields:

- id
- destruction_reference
- project_id
- reporting_period_id
- destruction_facility_id
- destruction_date
- batch_reference
- feed_quantity
- eligible_refrigerant_quantity
- destruction_efficiency
- destroyed_quantity
- residual_quantity
- certificate_reference
- status
- approved_by
- locked_at

## 6.20 Evidence File

Fields:

- id
- project_id
- entity_type
- entity_id
- document_type
- filename
- object_storage_key
- mime_type
- file_size
- uploaded_by
- uploaded_at
- checksum
- metadata
- status

## 6.21 Exception

Fields:

- id
- project_id
- exception_type
- severity
- affected_entity_type
- affected_entity_id
- description
- detected_at
- assigned_to
- resolution
- resolved_at
- resolved_by
- status

## 6.22 Audit Event

Fields:

- id
- user_id
- timestamp
- action
- entity_type
- entity_id
- previous_value
- new_value
- reason
- IP/device metadata where appropriate

---

# 7. Critical Ledger & Lineage Architecture

This is the most important technical part of the MVP.

## 7.1 Never Store Only "Current Quantity"

A current calculated quantity may be cached for performance, but the authoritative quantity must be derivable from movement events.

Example:

```text
Container C001

+ 5.2 kg Recovery R001
+ 4.1 kg Recovery R002
- 8.8 kg Transfer T001
- 0.2 kg recorded handling loss

Calculated balance = 0.3 kg
```

## 7.2 Lineage Graph

Every material movement creates an edge between physical custody nodes.

Example:

```text
R001 ──5.2kg──► C001
R002 ──4.1kg──► C001

C001 ──8.8kg──► T001
C002 ──7.5kg──► T001

T001 ──15.9kg──► D001
```

The application must support two queries:

### Forward trace

"Where did refrigerant from Recovery R001 ultimately go?"

### Backward trace

"Which recovery events contributed to Destruction D001?"

Both must work without manual reconstruction.

## 7.3 Partial Transfers

Partial quantities must be supported.

Example:

```text
C001 balance: 10 kg

Transfer:
C001 → T001 = 6 kg

Remaining C001 = 4 kg
```

## 7.4 Splits

Example:

```text
T001 = 20 kg

T001 → C010 = 8 kg
T001 → C011 = 12 kg
```

Lineage must be proportionally inherited unless a more specific composition allocation is recorded.

## 7.5 Mixing

Where multiple source containers enter one destination tank, the destination inherits all contributing source lineage.

The platform should preserve quantitative contribution where technically possible.

---

# 8. Core Workflows

# 8.1 Project Setup Workflow

1. Administrator creates project.
2. Select methodology and version.
3. Set country.
4. Set project proponent.
5. Assign project manager.
6. Add collection partners.
7. Add aggregation facilities.
8. Add laboratories.
9. Add destruction facilities.
10. Create reporting period.
11. Configure project rules.
12. Activate project.

Acceptance criteria:

- inactive projects cannot receive production transactions;
- every transaction must belong to a project;
- methodology version must be retained historically.

---

# 8.2 Technician Onboarding

1. Create technician.
2. Associate organisation.
3. Add qualification/certification if required.
4. Assign project.
5. Provide login.
6. Technician completes first login.
7. System verifies access.

Acceptance criteria:

- suspended technicians cannot submit new recovery events;
- technician identity is permanently recorded against submitted events.

---

# 8.3 Container Registration

1. Facility operator creates container.
2. System generates unique container code.
3. QR code generated.
4. Record tare weight.
5. Print/apply QR label.
6. Activate container.

QR should open the container record when scanned by authorized users.

Acceptance criteria:

- QR must be globally unique within platform;
- duplicate serial/QR should be blocked or flagged;
- container cannot accept quantity above configured capacity without warning/block.

---

# 8.4 Recovery Workflow

Mobile UX.

### Step 1: Identify project

Auto-select where technician has only one active project.

### Step 2: Identify collection point

Options:

- select existing;
- scan site code;
- create permitted location;
- capture GPS.

### Step 3: Identify equipment

Options:

- select existing;
- register new equipment.

Capture required equipment evidence.

### Step 4: Scan destination cylinder

System displays:

- cylinder ID;
- status;
- available capacity;
- expected refrigerant content if applicable.

### Step 5: Record recovery

Capture:

- start/end time;
- recovered quantity;
- refrigerant type if known;
- reason;
- service/decommission;
- required declarations.

### Step 6: Evidence

Capture:

- equipment photo;
- nameplate photo;
- optional recovery setup photo;
- any required document.

### Step 7: Attestation

Technician reviews and signs/accepts declaration.

### Step 8: Submit

System validates record.

### Step 9: Ledger posting

Once accepted according to project workflow:

```text
Recovery Event → Container
```

creates a material input transaction.

Acceptance criteria:

- recovery must have project;
- equipment;
- technician;
- destination container;
- timestamp;
- required quantity;
- required provenance data;
- required attestation;
- mandatory evidence according to configuration.

---

# 8.5 Facility Receipt

1. Operator scans cylinder.
2. System shows expected source records.
3. Record receipt date/time.
4. Inspect cylinder.
5. Record gross weight.
6. Confirm tare weight.
7. Calculate net contents.
8. Compare expected versus received.
9. Record discrepancy if applicable.
10. Accept container into inventory.

Acceptance criteria:

- receipt weight cannot silently overwrite recovery quantities;
- discrepancy generates exception above tolerance;
- damaged/leaking cylinder triggers exception;
- received custody change is recorded.

---

# 8.6 Consolidation / Transfer

1. Operator selects "Transfer".
2. Scan source container(s).
3. Scan destination container.
4. Display available source balances.
5. Record pre-transfer weights.
6. Enter/derive transferred quantities.
7. Record post-transfer weights.
8. Record handling loss if any.
9. Validate balance.
10. Submit transaction.
11. Update calculated inventory.
12. Create lineage relationships.

Acceptance criteria:

- transfer cannot exceed source available balance;
- source cannot equal destination;
- destination capacity cannot be materially exceeded;
- total inputs must equal output + recorded loss within configured tolerance;
- event cannot be deleted after posting;
- reversal/correction must use separate controlled transaction.

---

# 8.7 Sampling

1. Scan source container.
2. Create sample ID.
3. Record sample date/time.
4. Record sampler.
5. Record sampling method.
6. Record sample seal/reference.
7. Optional sample quantity.
8. Dispatch to lab.
9. Update sample status.

Statuses:

- Created
- Collected
- In Transit
- At Lab
- Analysed
- Accepted
- Rejected

---

# 8.8 Laboratory Analysis

1. Open sample.
2. Select laboratory.
3. Enter report number.
4. Enter analysis date/method.
5. Add refrigerant composition rows.
6. Record moisture/residue values where applicable.
7. Calculate or enter effective GWP.
8. Upload report.
9. Submit.
10. QA/project manager reviews.
11. Accept result.

Acceptance criteria:

- composition percentage should reconcile approximately to 100%, subject to configured tolerance;
- report attachment should be required before accepted status;
- accepted result must retain version history.

---

# 8.9 Shipment to Destruction

1. Create shipment.
2. Select destruction facility.
3. Add containers.
4. Record dispatch weights.
5. Upload shipping documents.
6. Dispatch.
7. At destination record receipt.
8. Record destination weights.
9. Compare dispatch vs received.
10. Trigger discrepancy exception if necessary.

Acceptance criteria:

- dispatched containers cannot simultaneously be available at origin;
- receipt transfers custody/location;
- quantity differences remain visible.

---

# 8.10 Destruction

1. Create destruction event.
2. Select shipment/container/batch.
3. Select destruction facility.
4. Record destruction batch.
5. Record destruction date.
6. Record feed quantity.
7. Link composition analysis.
8. Calculate eligible quantity.
9. Record destruction result.
10. Upload destruction certificate.
11. Review mass balance.
12. Approve.
13. Lock event.

Acceptance criteria:

- destruction quantity cannot exceed eligible available quantity;
- approved destruction event requires required evidence;
- destruction facility must be valid under project configuration;
- locked destruction event cannot be edited directly.

---

# 9. Mass Balance Engine

Mass balance is a first-class feature.

## 9.1 Required Balances

Calculate at:

- recovery event;
- container;
- storage location;
- project;
- reporting period;
- shipment;
- destruction batch.

## 9.2 Generic Formula

```text
Opening Balance
+ Recorded Inputs
- Recorded Outputs
- Recorded Destruction
- Approved Losses
± Approved Adjustments
= Closing Balance
```

## 9.3 Discrepancy Checks

Examples:

### Receipt discrepancy

```text
Expected cylinder content
vs
Measured received content
```

### Transfer discrepancy

```text
Source quantity removed
vs
Destination quantity received + handling loss
```

### Transport discrepancy

```text
Dispatch quantity
vs
Destruction facility receipt quantity
```

### Destruction discrepancy

```text
Eligible feed quantity
vs
Quantity reported destroyed + remaining quantity/loss
```

## 9.4 Tolerances

Store tolerance rules in configuration.

Do not hard-code a single universal percentage.

Severity:

- informational;
- warning;
- material exception;
- blocking exception.

---

# 10. Exception Management

The application must make missing or contradictory data visible.

## 10.1 Automatic Exceptions

Examples:

- missing mandatory recovery evidence;
- missing attestation;
- duplicate equipment serial;
- duplicate cylinder code;
- GPS outside expected area;
- cylinder overweight;
- source quantity exceeded;
- unexplained mass discrepancy;
- composition total outside tolerance;
- invalid/expired destruction facility permit;
- destruction event lacks laboratory analysis;
- destruction certificate missing;
- shipment discrepancy;
- attempted transaction involving closed container;
- reporting-period transaction dated outside period.

## 10.2 Exception Workflow

```text
Open
→ Assigned
→ Under Review
→ Resolved
or
→ Accepted with Justification
or
→ Rejected / Transaction Voided
```

Every resolution requires:

- user;
- timestamp;
- explanation;
- supporting evidence if applicable.

---

# 11. Evidence Management

## 11.1 Supported Evidence Categories

- equipment photograph;
- nameplate photograph;
- recovery photograph;
- signed declaration;
- site evidence;
- weight ticket;
- cylinder photograph;
- scale calibration certificate;
- transport document;
- sample custody record;
- lab report;
- lab accreditation;
- destruction facility permit;
- destruction facility validation;
- destruction certificate;
- exception evidence;
- miscellaneous project evidence.

## 11.2 File Controls

Store:

- original file;
- file hash/checksum;
- upload date;
- uploader;
- MIME type;
- linked record;
- document type.

Do not replace evidence files in place.

A replacement should create a new evidence version.

---

# 12. Audit Trail

Audit trail must cover:

- creation;
- modification;
- submission;
- approval;
- rejection;
- void;
- correction;
- file upload;
- status change;
- permissions change;
- reporting-period lock/unlock.

Audit events must be searchable by:

- user;
- date;
- project;
- entity;
- action.

For sensitive/critical records, retain old and new values.

---

# 13. Dashboard

MVP dashboard should prioritize operational integrity, not decorative analytics.

## 13.1 Project Summary

Show:

- total recovered kg;
- current inventory kg;
- quantity sampled;
- quantity dispatched;
- quantity received for destruction;
- quantity destroyed;
- estimated eligible quantity;
- number of open exceptions;
- percentage of records verification-ready.

## 13.2 Inventory

Show:

- containers in field;
- containers at aggregation;
- containers in transit;
- containers at destruction;
- empty containers;
- damaged/leaking containers.

## 13.3 Data Quality

Show:

- missing evidence;
- incomplete recovery events;
- unresolved discrepancies;
- missing laboratory results;
- missing certificates.

## 13.4 Recent Activity

Show material events only:

- recoveries;
- receipts;
- transfers;
- samples;
- shipments;
- destructions;
- exceptions.

---

# 14. Verification Readiness

Create a project/reporting-period readiness checker.

Example:

```text
Reporting Period Readiness

[PASS] All recovery events have required provenance data
[PASS] All accepted recoveries have attestations
[FAIL] 3 recovery events missing nameplate evidence
[PASS] All material movements reconcile
[FAIL] Shipment S-004 discrepancy unresolved
[PASS] Lab reports attached
[FAIL] Destruction batch D-002 missing certificate
```

A reporting period should not be marked "Ready for Verification" while blocking exceptions remain.

---

# 15. Reporting & Exports

## 15.1 Recovery Register

Columns include:

- recovery ID;
- project;
- date;
- technician;
- location;
- equipment;
- manufacturer;
- serial;
- refrigerant;
- quantity;
- cylinder;
- provenance tier;
- attestation status;
- evidence status.

## 15.2 Container Register

- container ID;
- serial;
- type;
- tare;
- capacity;
- current location;
- current balance;
- status.

## 15.3 Chain-of-Custody Report

Show chronological material events.

## 15.4 Lineage Report

For selected destruction batch:

```text
Destruction D001
├── Tank T001
│   ├── Cylinder C001
│   │   ├── Recovery R001
│   │   └── Recovery R002
│   └── Cylinder C002
│       └── Recovery R003
```

Include quantities at each edge.

## 15.5 Mass Balance Report

By:

- container;
- batch;
- facility;
- reporting period;
- project.

## 15.6 Evidence Index

Export:

- evidence reference;
- associated entity;
- document type;
- date;
- uploader;
- filename;
- checksum.

## 15.7 Verification Package

Generate downloadable archive containing:

```text
/project-summary
/recovery-register
/container-register
/chain-of-custody
/mass-balance
/lab-analysis
/destruction
/exceptions
/audit-log
/evidence/
```

Prefer machine-readable CSV/XLSX plus PDFs where useful.

---

# 16. UI / UX Information Architecture

## Desktop Navigation

```text
Dashboard
Projects
Recoveries
Containers
Movements
Samples
Shipments
Destruction
Exceptions
Reports
Administration
```

Within a project:

```text
Overview
Reporting Periods
Collection Points
Equipment
Recoveries
Inventory
Movements
Samples & Labs
Shipments
Destruction
Evidence
Exceptions
Audit
Reports
Settings
```

## Mobile Technician Navigation

Keep extremely simple:

```text
Home
New Recovery
Scan Container
My Recoveries
Tasks / Issues
Profile
```

Avoid exposing administrative complexity to field users.

---

# 17. Recommended Technical Architecture

The specific technology may vary, but the MVP should follow this architecture.

## 17.1 Frontend

Recommended:

- Next.js / React;
- TypeScript;
- responsive web application;
- Progressive Web App where practical.

Reasons:

- one codebase;
- mobile and desktop;
- QR/camera support;
- can later support offline functionality.

## 17.2 Backend

Options:

- Next.js server/API layer for small MVP;
- or dedicated Node/NestJS/FastAPI backend.

Recommendation:

Use a clearly separated service layer even if initially deployed together.

Critical domain rules must exist server-side.

## 17.3 Database

PostgreSQL.

Use relational integrity for:

- projects;
- transactions;
- containers;
- samples;
- shipments;
- users.

Do not use a graph database for MVP.

PostgreSQL can represent movement edges and lineage effectively.

Graph database can be reconsidered only if scale/query complexity later warrants it.

## 17.4 Object Storage

S3-compatible storage.

Examples:

- AWS S3;
- Cloudflare R2;
- Supabase Storage;
- equivalent.

Do not store large binary evidence directly in the relational database.

## 17.5 Authentication

Use mature authentication provider/library.

Requirements:

- email login;
- passwordless or password;
- secure sessions;
- RBAC;
- optional MFA;
- organization/project scope enforcement.

## 17.6 Background Jobs

Use jobs/queues for:

- export generation;
- evidence archive generation;
- file checksum;
- heavy lineage calculations if required;
- notifications.

## 17.7 API

Design internal API resources around domain entities.

Example:

```text
/api/projects
/api/recoveries
/api/containers
/api/container-events
/api/movements
/api/samples
/api/lab-results
/api/shipments
/api/destruction-events
/api/exceptions
/api/reports
```

---

# 18. Security Requirements

Minimum MVP:

- HTTPS only;
- password/session security;
- role-based permissions;
- project-level access isolation;
- server-side authorization;
- audit logs;
- secure object storage;
- signed URLs for private evidence;
- environment secret management;
- database backups;
- production/staging separation;
- rate limiting for sensitive endpoints;
- file upload validation;
- malware scanning where practical;
- encrypted data in transit and at rest through infrastructure.

Do not rely on hidden UI buttons for access control.

---

# 19. Data Integrity Requirements

Use database-level constraints wherever possible.

Examples:

- foreign keys;
- unique container code;
- unique recovery reference;
- non-negative quantities;
- valid event type;
- valid project associations;
- timestamps;
- immutable posted movement records;
- transaction boundaries around ledger posting.

Ledger operations must be atomic.

Example:

If a consolidation operation writes:

- transfer event;
- three source movements;
- one destination movement;
- balances;
- audit record;

either all must succeed or none must succeed.

---

# 20. Offline Strategy

Offline operation is desirable but should not destabilize MVP.

Recommended staged approach:

## MVP v1

Require connection for final submission.

Allow:

- temporary local draft;
- camera capture;
- form state preservation.

## MVP v1.1

Add offline recovery queue:

- locally generated UUID;
- local evidence cache;
- sync when connectivity restored;
- conflict detection;
- visible unsynced state.

Do not implement complex offline warehouse inventory transactions in first MVP.

---

# 21. QR Strategy

QR payload should not expose sensitive data.

Recommended:

```text
https://app.example.com/c/{opaque-container-id}
```

Requirements:

- unique;
- durable;
- printable;
- readable with mobile camera;
- replacement workflow if label damaged.

QR scan should validate user access before displaying details.

---

# 22. Notifications

Keep MVP notifications minimal.

Examples:

- recovery requires review;
- major mass discrepancy;
- shipment receipt mismatch;
- lab result available;
- missing destruction certificate;
- exception assigned;
- reporting period contains blocking issues.

In-app notifications are sufficient initially.

Email may be added where operationally useful.

---

# 23. MVP Development Phases

# Phase 0: Requirements & Domain Lock

Deliverables:

- Isometric requirement matrix;
- terminology glossary;
- workflow diagrams;
- entity relationship diagram;
- status/state definitions;
- field dictionary;
- evidence matrix;
- role matrix;
- mass-balance rules;
- lineage rules;
- exception catalogue.

No production feature implementation before these are substantially complete.

Exit criteria:

- complete sample lifecycle can be represented in proposed model;
- no critical requirement depends on free-text workaround;
- project owner approves data model and workflow.

---

# Phase 1: Foundation

Build:

- repository;
- environments;
- database;
- authentication;
- RBAC;
- organisations;
- users;
- projects;
- reporting periods;
- master data;
- audit framework;
- evidence storage foundation.

Tests:

- authentication;
- authorization;
- tenant/project isolation;
- audit events;
- file access.

Exit criteria:

- secure authenticated user can access only permitted projects;
- project and reporting period lifecycle works.

---

# Phase 2: Collection & Recovery

Build:

- collection points;
- equipment;
- technicians;
- containers;
- QR generation;
- mobile recovery form;
- GPS;
- camera uploads;
- attestations;
- recovery review/acceptance.

Tests:

- complete recovery;
- missing evidence;
- wrong container;
- invalid technician;
- duplicate references;
- mobile responsiveness.

Exit criteria:

A technician can complete an end-to-end recovery and project manager can review it.

---

# Phase 3: Inventory & Chain of Custody

Build:

- facility receipt;
- weighing;
- container ledger;
- transfers;
- consolidation;
- splits;
- relocation;
- losses;
- lineage engine;
- container balance.

This phase requires the highest engineering scrutiny.

Tests:

- partial transfer;
- multi-source consolidation;
- split;
- multi-stage lineage;
- transfer exceeding balance;
- destination capacity;
- recorded loss;
- reversal;
- concurrent transaction attempts.

Exit criteria:

Any container's current balance can be recreated entirely from its ledger.

Any destination batch can be traced back to all contributing recoveries.

---

# Phase 4: Sampling & Laboratory

Build:

- samples;
- sampling workflow;
- laboratory master data;
- lab composition rows;
- report upload;
- analysis approval;
- effective GWP data field/model.

Tests:

- multiple refrigerant components;
- invalid totals;
- missing report;
- rejected sample;
- revised analysis.

Exit criteria:

Accepted composition data can be tied unambiguously to the correct physical material.

---

# Phase 5: Shipment & Destruction

Build:

- destruction facilities;
- facility validation data;
- shipments;
- dispatch;
- receipt;
- destruction event;
- destruction evidence;
- destruction lock.

Tests:

- dispatch/receipt reconciliation;
- missing facility approval;
- over-destruction;
- certificate missing;
- shipment discrepancy;
- locked destruction.

Exit criteria:

System supports complete physical chain from recovery to destruction.

---

# Phase 6: Mass Balance & Exceptions

Build:

- mass-balance engine;
- discrepancy rules;
- exceptions;
- resolution workflow;
- data-quality engine;
- verification readiness.

Tests:

- known reconciliation scenarios;
- injected discrepancies;
- threshold behavior;
- unresolved exception blocking;
- accepted-with-justification behavior.

Exit criteria:

System independently identifies deliberately inserted data-integrity problems.

---

# Phase 7: Reports & Verifier Experience

Build:

- dashboards;
- recovery register;
- container register;
- chain-of-custody report;
- lineage visualization;
- mass balance;
- evidence index;
- audit history;
- verifier read-only role;
- export package.

Exit criteria:

A reviewer with no database access can verify a sample destruction batch through the UI and exported evidence package.

---

# Phase 8: Hardening & Pilot

Perform:

- security review;
- performance testing;
- permission testing;
- mobile testing;
- browser testing;
- backup/restore test;
- end-to-end scenario;
- user acceptance testing;
- seeded pilot dataset;
- error logging;
- monitoring;
- production deployment.

Exit criteria:

Pilot team can run a real or controlled field project without spreadsheets being required for core chain-of-custody calculations.

---

# 24. Testing Strategy

## 24.1 Unit Tests

Critical modules:

- balance calculations;
- lineage allocation;
- transfer validation;
- permission logic;
- reporting period rules;
- exception thresholds.

## 24.2 Integration Tests

Test:

- recovery → inventory;
- inventory → transfer;
- transfer → sample;
- sample → shipment;
- shipment → destruction;
- destruction → reporting.

## 24.3 End-to-End Tests

Automate primary workflows through browser.

Required scenarios:

### Scenario A: Simple Path

```text
Recovery → Cylinder → Destruction
```

### Scenario B: Consolidation

```text
R1 → C1
R2 → C2
C1 + C2 → T1
T1 → D1
```

### Scenario C: Multi-stage

```text
R1/R2 → C1
R3 → C2
C1 + C2 → T1
T1 → T2
T2 → D1
```

### Scenario D: Split

```text
C1 → T1
T1 → C2 + C3
C2 → D1
C3 → D2
```

### Scenario E: Discrepancy

Include deliberate loss beyond tolerance and confirm blocking exception.

## 24.4 UAT

Use realistic sample data and physical labels.

Have actual prospective users perform:

- recovery;
- receipt;
- transfer;
- sample;
- shipment;
- destruction;
- verification.

---

# 25. Required Demo Dataset

Seed environment with:

- 1 project;
- 2 collection partners;
- 5 technicians;
- 5 collection points;
- 20 equipment assets;
- 15 cylinders;
- 2 aggregation tanks;
- 30 recovery events;
- 10 transfer events;
- 3 samples;
- 3 lab analyses;
- 2 shipments;
- 1 destruction facility;
- 2 destruction events;
- several deliberate exceptions.

This allows meaningful system testing from day one.

---

# 26. Definition of Done

A feature is not done when only its UI exists.

Definition of Done:

- requirements satisfied;
- database migration included;
- server-side validation;
- permission enforcement;
- audit logging;
- error states;
- responsive UI;
- automated tests;
- relevant end-to-end test;
- documentation updated;
- no known critical defect;
- acceptance criteria demonstrated.

---

# 27. MVP Acceptance Test

The final MVP must pass this controlled scenario.

## Setup

Create:

- Project P001
- Technician T001
- Equipment E001, E002 and E003
- Cylinders C001, C002
- Aggregation tank A001
- Laboratory L001
- Destruction facility D-FAC-001

## Recovery

```text
E001 → C001 = 4.0 kg
E002 → C001 = 3.0 kg
E003 → C002 = 5.0 kg
```

Total expected = 12.0 kg.

## Receipt

Measured:

```text
C001 = 6.9 kg
C002 = 4.9 kg
```

Difference = 0.2 kg.

System must display discrepancy according to configured tolerance.

## Consolidation

```text
C001 → A001 = 6.8 kg
C002 → A001 = 4.8 kg
Handling loss = 0.2 kg
```

A001 balance = 11.6 kg.

## Sampling

Sample A001.

Attach analysis identifying eligible refrigerant composition.

## Shipment

Dispatch A001 at recorded quantity.

Receive at destruction facility.

Create shipment discrepancy if receipt differs above tolerance.

## Destruction

Record valid destruction quantity and certificate.

## Verification

Auditor opens destruction event and can navigate backwards:

```text
Destruction
→ A001
→ C001/C002
→ E001/E002/E003 recoveries
→ technician records
→ collection points
→ attestations
→ evidence
```

The system must also show all losses and discrepancies.

Passing this scenario is the core MVP acceptance condition.

---

# 28. Developer Guardrails

These requirements are non-negotiable.

## Do Not

- store movements by simply updating current container quantity;
- allow hard deletion of posted transactions;
- allow frontend-only validation;
- represent refrigerant transfers only as text notes;
- flatten lineage during aggregation;
- silently modify historical quantities;
- hard-code all Isometric rules into UI components;
- permit evidence replacement without history;
- allow destructive edits after reporting-period lock;
- build dashboard cosmetics before ledger correctness.

## Must

- use stable UUIDs;
- use decimal/numeric database types for quantities;
- store units explicitly;
- use timezone-aware timestamps;
- retain methodology version;
- keep transaction ledger atomic;
- preserve complete audit history;
- keep evidence linked to exact event/entity;
- support forward and backward lineage;
- test mass balance with automated scenarios.

---

# 29. Suggested Repository Structure

Example:

```text
/apps
  /web
  /api

/packages
  /domain
  /database
  /auth
  /ui
  /validation
  /reporting
  /config

/docs
  /requirements
  /architecture
  /data-model
  /workflows
  /methodology
  /testing

/tests
  /unit
  /integration
  /e2e
```

If using a single Next.js application initially, retain logical separation between:

- UI;
- application services;
- domain logic;
- persistence;
- integrations.

---

# 30. Documentation Required in Repository

Maintain:

```text
README.md
ARCHITECTURE.md
DATA_MODEL.md
DOMAIN_RULES.md
ISOMETRIC_REQUIREMENTS_MATRIX.md
EVIDENCE_MATRIX.md
ROLE_PERMISSION_MATRIX.md
MASS_BALANCE_RULES.md
LINEAGE_MODEL.md
EXCEPTION_CATALOGUE.md
TEST_STRATEGY.md
DEPLOYMENT.md
CHANGELOG.md
```

These documents must remain synchronized with the implementation.

---

# 31. Isometric Requirements Matrix

Before coding, create a structured matrix with at least these columns:

| ID | Protocol Section | Requirement | Data Required | Entity | Mandatory? | Capture Method | Evidence | Validation | Report Output | Implemented | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|

Every applicable methodology requirement should map to the system.

The matrix becomes the compliance traceability source of truth.

---

# 32. Evidence Matrix

Create:

| Event | Required Evidence | Source | Mandatory Rule | Retention | Verifier Visibility |
|---|---|---|---|---|---|
| Recovery | Equipment photo | Technician | Configurable | Project retention | Yes |
| Recovery | Nameplate photo | Technician | Configurable | Project retention | Yes |
| Recovery | Attestation | Technician | Required where applicable | Project retention | Yes |
| Receipt | Weight record | Facility | Required | Project retention | Yes |
| Sample | Lab report | Laboratory | Required before acceptance | Project retention | Yes |
| Shipment | Transport document | Logistics | Configurable | Project retention | Yes |
| Destruction | Certificate | Facility | Required | Project retention | Yes |

Exact mandatory status must be aligned to protocol/project requirements.

---

# 33. Role-Permission Matrix

Create permissions by action rather than only page visibility.

Example:

| Action | Admin | PM | Technician | Facility | Lab | Verifier |
|---|---:|---:|---:|---:|---:|---:|
| Create recovery | Yes | Yes | Yes | No | No | No |
| Accept recovery | Yes | Yes | No | No | No | No |
| Post transfer | Yes | Limited | No | Yes | No | No |
| Enter lab result | Yes | Limited | No | No | Yes | No |
| Approve destruction | Yes | Yes | No | No | No | No |
| View audit log | Yes | Yes | Limited | Limited | Limited | Yes |
| Modify locked period | Controlled | No | No | No | No | No |

Final matrix should use explicit permissions such as:

```text
recovery.create
recovery.submit
recovery.review
movement.create
movement.reverse
sample.create
analysis.submit
destruction.approve
period.lock
audit.read
```

---

# 34. Product Decisions to Resolve Before Build

These are legitimate product decisions and should not be guessed by the developer.

1. Exact countries covered by first pilot.
2. Whether field collection will work where connectivity is poor.
3. Who owns/labels cylinders.
4. Whether collection technicians are employees or third parties.
5. Whether recovery quantity is measured directly or estimated in any workflow.
6. Whether facilities have calibrated scales.
7. Whether weighing evidence must always be photographed.
8. Whether lab access will be direct or project staff will enter results.
9. Whether destruction facilities receive platform logins.
10. Exact Isometric provenance tier targeted for first project.
11. Exact project-specific tolerance values.
12. Required approval workflow before records are accepted.
13. Data retention requirement.
14. Whether payments per recovered kg need to be tracked in MVP.
15. Whether operational GHG data required by the methodology will be managed inside this MVP or through a controlled external calculation/import process.

Until decided, implement configuration points instead of inventing policy.

---

# 35. Post-MVP Roadmap

After successful pilot, consider:

## Phase A

- offline-first technician app;
- Bluetooth scale integration;
- automated QR label printing;
- bulk imports;
- multi-language field UI.

## Phase B

- refrigerant analyser integrations;
- laboratory API;
- OCR extraction;
- automated document validation;
- automatic missing-evidence detection.

## Phase C

- GHG quantification engine;
- credit calculation;
- Isometric registry integration if available;
- verifier collaboration;
- digital project submission.

## Phase D

- supplier/technician payment workflows;
- fraud/anomaly detection;
- geospatial anomaly detection;
- duplicate equipment detection;
- cryptographic evidence timestamping;
- external project APIs.

---

# 36. Key Architectural Decision

The MVP should be treated as:

> **A controlled material ledger with evidence and workflow around it.**

It should not be treated as:

> **A collection of forms with a dashboard.**

If the ledger, lineage, audit and evidence architecture are correct, additional MRV workflows can be added safely.

If those foundations are wrong, a visually polished application will not be reliable enough for verification.

---

# 37. Source References

This plan is informed by the current public materials available as of 13 August 2026.

Primary methodology reference:

- Isometric Registry, **HFC and ODS Recovery and Destruction v1.0**  
  https://registry.isometric.com/protocol/hfc-ods-destruction/1.0

Reference architecture / adjacent-industry examples:

- Veriflux, **Traceability platform / Collect / Ledger / end-to-end chain of custody**  
  https://www.veriflux.io/
- Veriflux, **End-to-End Traceability**  
  https://www.veriflux.io/end-to-end-traceability
- Recoolit public materials describing refrigerant recovery, aggregation and MRV approach  
  https://www.recoolit.com/

The governing project requirements should ultimately be checked against the applicable Isometric protocol, project-specific monitoring plan, approved destruction-facility requirements and verifier feedback before production deployment.

---

# 38. Immediate Next Action

Before generating application code, the development team should complete these four artifacts:

```text
1. ISOMETRIC_REQUIREMENTS_MATRIX.md
2. DATA_MODEL.md + ERD
3. LINEAGE_AND_MASS_BALANCE_SPEC.md
4. MVP_WORKFLOW_AND_SCREEN_MAP.md
```

Only after these are reviewed should Phase 1 implementation begin.

This avoids the most common failure mode: building attractive recovery forms first and discovering later that the underlying material ledger cannot support verification.
