# Developer Brief: Refrigerant MRV & Chain-of-Custody System

## Objective

Build a lightweight, mobile-first MRV platform for refrigerant recovery and destruction projects.

The system should capture field-level refrigerant recovery data, maintain complete chain-of-custody through cylinders, transfers, aggregation, sampling and destruction, and produce audit-ready records aligned with Isometric HFC/ODS Recovery and Destruction requirements.

Reference concepts:
- Recoolit refrigerant MRV model
- Isometric HFC/ODS Recovery and Destruction Protocol
- Veriflux-style traceability used in adjacent industries such as Used Cooking Oil

Do not simply clone these platforms. Build specifically around the required refrigerant MRV workflow.

## Core Principle

Every kilogram of refrigerant should be traceable from:

**Source equipment → Recovery event → Cylinder → Transfers/Aggregation → Sampling/Lab Analysis → Shipment → Destruction**

The system must preserve the lineage even when material from several cylinders is combined or later split.

## Core Modules

### 1. Project Management
Capture:
- Project
- Country / geography
- Project owner
- Collection partners
- Technicians
- Facilities
- Destruction facilities

### 2. Collection Points & Equipment
Capture:
- Site / collection point
- GPS location
- Address
- Equipment type
- Manufacturer
- Serial number
- Nameplate refrigerant type
- Nameplate charge
- Equipment status
- Servicing vs decommissioning
- Supporting photographs

### 3. Recovery Event

Mobile-first workflow for technicians.

Capture:
- Unique recovery ID
- Technician
- Date/time
- GPS location
- Source equipment
- Refrigerant type, if known
- Estimated/recovered quantity
- Destination cylinder
- Reason for servicing/removal
- Required declarations/attestations
- Photos
- Notes
- Digital signature where required

Where possible, automatically capture timestamps and GPS rather than relying on manual entry.

### 4. Cylinder / Container Management

Each physical cylinder/container must have a unique system ID, preferably QR-based.

Capture:
- Container ID
- QR code
- Container type
- Tare weight
- Current gross/net weight
- Current location
- Current holder
- Refrigerant content
- Condition
- Damage/leakage flag
- Status

Statuses may include:
- Empty
- In use
- Received
- Stored
- In transfer
- Aggregated
- Sampled
- Sent for destruction
- Closed

### 5. Transfers & Aggregation

Critical requirement.

The system must support:

```text
Cylinder A + Cylinder B → Tank X
Tank X → Tank Y
Tank Y → Destruction Batch Z
```

For every movement capture:
- Source container
- Destination container
- Date/time
- Quantity transferred
- Operator
- Location
- Pre-transfer weight
- Post-transfer weight
- Supporting evidence

Maintain the full parent/child lineage permanently.

Do not overwrite historical container balances.

### 6. Mass Balance

The system should continuously calculate:

```text
Opening quantity
+ Inflows
- Outflows
- Destruction
- Recorded losses
= Closing quantity
```

Provide:
- Mass balance by container
- Mass balance by collection partner
- Mass balance by batch
- Mass balance by project

Flag unexplained discrepancies above configurable thresholds.

### 7. Sampling & Refrigerant Analysis

Capture:
- Sample ID
- Source container/batch
- Sampling date/time
- Technician
- Laboratory
- Analysis method
- Refrigerant species
- Concentration %
- Effective GWP
- Moisture
- Residue / contaminants
- Supporting lab report
- QA/QC documentation
- Deviations/comments

Allow uploaded laboratory reports to be linked directly to the relevant container/batch.

### 8. Shipment & Destruction

Capture:
- Shipment ID
- Source containers
- Destination destruction facility
- Dispatch date
- Receipt date
- Dispatch weight
- Received weight
- Transport documents
- Destruction batch
- Destruction date
- Quantity destroyed
- Destruction technology
- Destruction certificate
- Supporting documents

The system must reconcile quantities across dispatch, receipt and destruction.

### 9. Evidence & Document Management

Every important record should allow supporting evidence such as:
- Photos
- Signed attestations
- Weight tickets
- Transport documents
- Lab reports
- Destruction certificates
- Facility documentation

Evidence must be linked to the relevant underlying event/entity.

### 10. Audit Trail

This is mandatory.

For every material record:
- Created by
- Created timestamp
- Last modified by
- Modification timestamp
- Previous value
- New value

Avoid destructive edits.

Prefer append-only event records for operational transactions.

Deleted records should normally be soft-deleted or voided with a reason, not permanently removed.

## Recommended Data Model

Core entities:

```text
Project
Organisation
User
Technician
CollectionPoint
Equipment
RecoveryEvent
Container
ContainerMovement
TransferEvent
Sample
LabAnalysis
Shipment
DestructionFacility
DestructionEvent
Evidence
Attestation
AuditEvent
```

The transfer/movement model must support many-to-many lineage.

Example:

```text
Recovery R001 → Cylinder C001
Recovery R002 → Cylinder C001

Cylinder C001 → Tank T001
Cylinder C002 → Tank T001

Tank T001 → Destruction D001
```

The system should be able to trace backwards from D001 to every contributing recovery event.

## User Roles

Initially support:

### Field Technician
- Create recovery records
- Scan cylinders
- Upload photos
- Capture signatures

### Collection Facility Operator
- Receive cylinders
- Weigh cylinders
- Transfer / consolidate refrigerant
- Manage storage

### Lab / Quality User
- Record sampling
- Upload analysis

### Project Manager
- Review records
- Resolve exceptions
- Manage projects

### Administrator
- Manage users
- Configure master data
- Correct records with audit trail

### Auditor / Verifier
- Read-only access
- View lineage
- View evidence
- Export reports

## Key Screens

Minimum MVP:

1. Dashboard
2. Projects
3. Collection points
4. Equipment
5. New recovery event
6. Cylinder/container register
7. Scan QR
8. Receive cylinder
9. Transfer/consolidate refrigerant
10. Container lineage view
11. Sampling / lab results
12. Shipments
13. Destruction records
14. Mass-balance dashboard
15. Exceptions
16. Evidence/document viewer
17. Audit trail
18. Reporting/export

## Mobile Requirements

Field workflows should be optimized for phones.

Important capabilities:
- QR scanning
- Camera/photo upload
- GPS capture
- Offline-capable data entry if feasible
- Digital signatures
- Simple large-form controls
- Minimum typing

## Validation Rules

Examples:
- A transfer cannot exceed available container quantity.
- Destination and source container cannot be identical.
- Destruction quantity cannot exceed available eligible quantity.
- Required recovery fields cannot be skipped.
- Every cylinder must have a unique identifier.
- Weight readings should include units and measurement date.
- Material edits must create audit events.
- Closed destruction batches should become locked except through controlled correction workflows.

## Reporting Requirements

Provide exports for:
- Recovery register
- Container inventory
- Chain-of-custody
- Transfer history
- Mass balance
- Sampling and lab results
- Destruction records
- Evidence register
- Audit history
- Project summary

Prefer CSV/XLSX exports plus printable PDF summaries where useful.

## Technical Design Principles

Prioritize:
- Relational database as source of truth
- Strong IDs for every entity
- Event-based movement records
- Clear separation between master data and transactions
- API-first backend
- Mobile-responsive frontend
- File/object storage for evidence
- Role-based access control
- Complete audit logging
- Automated tests for mass-balance and lineage logic

Do not encode critical business logic only in the frontend.

## Important Constraint

Do not start by building screens.

First produce:

1. Complete Isometric requirements matrix
2. Entity relationship model
3. State/status model
4. Refrigerant movement/lineage model
5. Mass-balance logic
6. Evidence requirements
7. Validation rules
8. Role/permission matrix
9. MVP workflow diagrams

Only after those are reviewed should implementation begin.

## MVP Success Criteria

The MVP is successful if we can demonstrate this complete scenario:

```text
Technician recovers refrigerant from equipment
→ records recovery using phone
→ refrigerant enters QR-coded cylinder
→ facility receives and weighs cylinder
→ several cylinders are consolidated
→ resulting tank is sampled
→ lab result is attached
→ tank is shipped to destruction
→ destruction certificate is recorded
→ system reconciles mass balance
→ auditor can trace the destroyed quantity backwards to every original recovery event and supporting evidence.
```

## Future Enhancements

Keep architecture open for:
- IoT / Bluetooth weighing scales
- Refrigerant analyzer integrations
- Automatic OCR of certificates
- API integrations with laboratories
- Carbon credit calculation
- Isometric registry/API integration
- Automated anomaly detection
- Verifier portal
- Supplier payments
- Technician payment-per-kg workflows
- Multi-country regulatory configurations