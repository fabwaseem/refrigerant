# Isometric Requirements Matrix

**Status:** Draft v0.1 — **requires verification against the published protocol**
**Methodology:** Isometric HFC and ODS Recovery and Destruction v1.0
**Source:** https://registry.isometric.com/protocol/hfc-ods-destruction/1.0

---

## ⚠️ Read this before using the matrix

This matrix was derived from the project briefs in `docs/`, **not** from the protocol
document itself. Clause references are therefore **placeholders** (`§TBC`) rather than
invented section numbers.

Before this matrix can serve as the compliance traceability source of truth (plan §31), a
methodology owner must:

1. Read the published protocol and replace every `§TBC` with the real clause reference.
2. Confirm each **Mandatory?** value — several are marked `Config` because the briefs say
   they vary by project, and guessing them would encode policy we were told not to invent
   (plan §34).
3. Add any requirement the briefs did not mention. Absence from this table is **not**
   evidence that the protocol is silent.

Rows are numbered `REQ-nn` and referenced from schema comments and tests, so renumbering
is expensive — append rather than reorder.

**Legend — Mandatory?**
`Yes` always required · `Config` project-configurable · `Cond.` conditional on another field

---

## A. Project & governance

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-01 | §TBC | Project registered against a named methodology version | methodology, methodology_version | Project | Yes | Admin form | — | Version immutable once transactions exist | Project summary | ☐ | ☐ |
| REQ-02 | §TBC | Every transaction belongs to exactly one project | project_id on all tables | All | Yes | System | — | NOT NULL + FK | All | ☐ | ☐ |
| REQ-03 | §TBC | Reporting period defined with explicit start/end and timezone | period_start, period_end, timezone | ReportingPeriod | Yes | Admin form | — | No overlapping open periods per project | Project summary | ☐ | ☐ |
| REQ-04 | §TBC | Transactions dated outside their reporting period are flagged | occurred_at vs period bounds | Exception | Yes | System | — | Raise exception on post | Exceptions | ☐ | ☐ |
| REQ-05 | §TBC | Locked period rejects further material transactions | period.status | ReportingPeriod | Yes | System | — | Reject write when status = Locked | Audit | ☐ | ☐ |

## B. Provenance — source equipment & recovery

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-10 | §TBC | Source equipment identified before recovery | manufacturer, model, serial, type | Equipment | Yes | Scan or form | Nameplate photo | Serial unique within project (warn on dup) | Recovery register | ☐ | ☐ |
| REQ-11 | §TBC | Nameplate refrigerant and charge recorded | nameplate_refrigerant, nameplate_charge, unit | Equipment | Yes | Form | Nameplate photo | Charge > 0 | Recovery register | ☐ | ☐ |
| REQ-12 | §TBC | Recovery attributed to an identified technician | technician_id | RecoveryEvent | Yes | Session | — | Technician active and not suspended | Recovery register | ☐ | ☐ |
| REQ-13 | §TBC | Technician holds valid certification at time of recovery | licence, licence_expiry | Technician | Config | Master data | Certificate | expiry > recovery date | Recovery register | ☐ | ☐ |
| REQ-14 | §TBC | Recovery location captured, preferably automatically | latitude, longitude | RecoveryEvent | Yes | Device GPS | GPS record | Within tolerance of site coords, else flag | Recovery register | ☐ | ☐ |
| REQ-15 | §TBC | Recovery timestamp captured automatically, not typed | recovered_at | RecoveryEvent | Yes | System clock | — | Not in the future | Recovery register | ☐ | ☐ |
| REQ-16 | §TBC | Recovered quantity recorded with explicit unit | quantity, quantity_unit | RecoveryEvent | Yes | Form | — | > 0; flag if > nameplate charge | Recovery register | ☐ | ☐ |
| REQ-17 | §TBC | Servicing vs decommissioning distinguished | activity, service_reason | RecoveryEvent | Yes | Form | — | Enum | Recovery register | ☐ | ☐ |
| REQ-18 | §TBC | Declaration that refrigerant was not reused or resold | reuse_confirmation | RecoveryEvent | Yes | Form | Attestation | Required before Accepted | Recovery register | ☐ | ☐ |
| REQ-19 | §TBC | Declaration of no double-claimed incentive | existing_incentive_confirmation | RecoveryEvent | Config | Form | Attestation | Required before Accepted | Recovery register | ☐ | ☐ |
| REQ-20 | §TBC | Technician attestation signed against a versioned text | declaration_text_version, signed_at, signature | Attestation | Yes | Signature | Signed attestation | Required before Accepted | Evidence index | ☐ | ☐ |
| REQ-21 | §TBC | Provenance tier assigned and justified | provenance_tier | RecoveryEvent | Config | Derived | Supporting evidence | Tier rules per project config | Recovery register | ☐ | ☐ |
| REQ-22 | §TBC | Equipment photograph captured | file | EvidenceFile | Config | Camera | Equipment photo | Required before Accepted | Evidence index | ☐ | ☐ |

## C. Custody — containers & movements

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-30 | §TBC | Every container uniquely and durably identified | container_code, qr_code | Container | Yes | System | Label photo | Globally unique; duplicate blocked | Container register | ☐ | ☐ |
| REQ-31 | §TBC | Tare weight recorded before first use | tare_weight, unit | Container | Yes | Weighing | Weight ticket | > 0 | Container register | ☐ | ☐ |
| REQ-32 | §TBC | Container contents derived from movement events, never stored | — | MaterialMovement | Yes | System | — | Balance = Σ ledger; no direct writes | Mass balance | ☐ | ☐ |
| REQ-33 | §TBC | Receipt at facility records measured gross and net weight | gross, tare, net, measured_at, measured_by | ContainerWeighing | Yes | Weighing | Weight ticket | Net = gross − tare | Chain of custody | ☐ | ☐ |
| REQ-34 | §TBC | Measured receipt compared to declared; variance surfaced | expected vs measured | Exception | Yes | System | — | Exception above configured tolerance | Exceptions | ☐ | ☐ |
| REQ-35 | §TBC | Scale calibration evidenced | scale_reference, calibration_reference | ContainerWeighing | Config | Form | Calibration certificate | Certificate not expired | Evidence index | ☐ | ☐ |
| REQ-36 | §TBC | Transfers record source, destination, quantity, operator, time | movement lines | MaterialMovement | Yes | Scan + form | — | Source ≠ destination; ≤ available | Transfer history | ☐ | ☐ |
| REQ-37 | §TBC | Multi-source consolidation supported without flattening lineage | many source lines → one destination | MaterialMovement | Yes | System | — | Lineage edge per source | Lineage report | ☐ | ☐ |
| REQ-38 | §TBC | Handling losses recorded explicitly, not absorbed | loss_quantity, reason | MaterialMovement | Yes | Form | — | Inputs = outputs + loss ± tolerance | Mass balance | ☐ | ☐ |
| REQ-39 | §TBC | Destination capacity not materially exceeded | capacity vs resulting balance | Container | Yes | System | — | Block or warn per config | Exceptions | ☐ | ☐ |
| REQ-40 | §TBC | Posted movements immutable; corrections are new transactions | — | MaterialMovement | Yes | System | — | No UPDATE/DELETE on posted rows | Audit | ☐ | ☐ |
| REQ-41 | §TBC | Custody holder recorded at each transfer | holder / location | ContainerEvent | Yes | System | — | Non-null | Chain of custody | ☐ | ☐ |

## D. Composition — sampling & laboratory

REQ-52 is **partial**: the laboratory and its accreditation status are recorded and
surfaced, but "approved for this project" is not enforced — there is no project↔laboratory
approval list to check against, and inventing one would pre-empt open question 8 below.
Any active organisation of type `laboratory` can currently be selected.

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-50 | §TBC | Sample traceable to the exact container/batch analysed | source_container_id, seal_reference | Sample | Yes | Scan + form | Custody record | FK to container | Lab results | ✅ | ✅ |
| REQ-51 | §TBC | Sampling method and sampler recorded | sampling_method, sampled_by, sampled_at | Sample | Yes | Form | — | Non-null | Lab results | ✅ | ✅ |
| REQ-52 | §TBC | Laboratory identified and accreditation recorded | laboratory_id, accreditation_status | LabAnalysis | Yes | Form | Accreditation doc | Lab must be approved for project | Lab results | ◐ | ◐ |
| REQ-53 | §TBC | Composition recorded per species with concentration | species, concentration_percentage | LabAnalysisComponent | Yes | Form | Lab report | Σ ≈ 100% within tolerance | Lab results | ✅ | ✅ |
| REQ-54 | §TBC | Effective GWP derived from confirmed composition | effective_gwp | LabAnalysis | Yes | Derived | Lab report | Recomputed server-side, not trusted from input | Lab results | ✅ | ✅ |
| REQ-55 | §TBC | Eligible mass fraction determined | eligible_hfc_mass | LabAnalysis | Yes | Derived | Lab report | ≤ 100% | Destruction | ✅ | ✅ |
| REQ-56 | §TBC | Moisture and residue recorded where applicable | moisture_result, residue_result | LabAnalysis | Config | Form | Lab report | Within method limits | Lab results | ✅ | ✅ |
| REQ-57 | §TBC | Laboratory report attached before result accepted | report_file_id | LabAnalysis | Yes | Upload | Lab report | Required for status = Accepted | Evidence index | ✅ | ✅ |
| REQ-58 | §TBC | Revised analyses retain prior versions | version history | LabAnalysis | Yes | System | — | Append-only; no in-place edit | Audit | ✅ | ✅ |

## E. Destruction

REQ-61 is **partial**: the destruction technology and DRE are recorded, surfaced, and
required before approval — but "DRE ≥ methodology threshold" is not compared against
anything, because no methodology threshold exists to compare against. Supplying a
plausible-looking default would be worse than the gap: it would read as a check that
had passed. The threshold belongs in project configuration once the methodology owner
supplies it.

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-60 | §TBC | Destruction facility approved and permitted for the project | permit_reference, permit_expiry, validation_status | DestructionFacility | Yes | Master data | Permit, validation | Permit valid at destruction date | Destruction | ✅ | ✅ |
| REQ-61 | §TBC | Destruction technology and DRE recorded | destruction_technology, dre | DestructionFacility | Yes | Master data | Validation report | DRE ≥ methodology threshold | Destruction | ◐ | ◐ |
| REQ-62 | §TBC | Shipment dispatch and receipt weights both recorded | dispatch_net, received_net | ShipmentLine | Yes | Weighing | Transport doc | Variance flagged above tolerance | Shipments | ✅ | ✅ |
| REQ-63 | §TBC | Transport documentation retained | transport_document_reference | Shipment | Config | Upload | Transport doc | Required before receipt confirmed | Evidence index | ✅ | ✅ |
| REQ-64 | §TBC | Destruction event linked to the material actually destroyed | shipment/container/batch refs | DestructionEvent | Yes | System | — | FK chain resolves to recoveries | Lineage report | ✅ | ✅ |
| REQ-65 | §TBC | Destroyed quantity cannot exceed eligible quantity | feed, eligible, destroyed | DestructionEvent | Yes | System | — | destroyed ≤ eligible ≤ feed | Destruction | ✅ | ✅ |
| REQ-66 | §TBC | Destruction certificate attached before approval | certificate_reference, file | DestructionEvent | Yes | Upload | Certificate | Required for status = Approved | Evidence index | ✅ | ✅ |
| REQ-67 | §TBC | Approved destruction event locked against edits | locked_at, locked_by | DestructionEvent | Yes | System | — | Locked rows reject UPDATE | Audit | ✅ | ✅ |

## F. Integrity, evidence & verification

| ID | Clause | Requirement | Data required | Entity | Mandatory? | Capture | Evidence | Validation | Report | Impl | Tested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ-70 | §TBC | Every material record has a complete audit trail | actor, action, before, after, reason, timestamp | AuditEvent | Yes | System | — | Append-only; no delete | Audit history | ☐ | ☐ |
| REQ-71 | §TBC | Evidence linked to the specific event it supports | entity_type, entity_id | EvidenceFile | Yes | System | — | FK resolves | Evidence index | ☐ | ☐ |
| REQ-72 | §TBC | Evidence integrity verifiable | checksum, size, mime_type | EvidenceFile | Yes | System | — | SHA-256 computed on upload | Evidence index | ☐ | ☐ |
| REQ-73 | §TBC | Evidence never replaced in place; replacement is a new version | supersedes_id, version | EvidenceFile | Yes | System | — | Old row retained | Evidence index | ☐ | ☐ |
| REQ-74 | §TBC | Deletions are soft/voided with a reason, never hard | voided_at, void_reason | All material | Yes | System | — | No hard DELETE | Audit | ☐ | ☐ |
| REQ-75 | §TBC | Mass balance reconciles across the full chain | see LINEAGE_AND_MASS_BALANCE_SPEC | — | Yes | System | — | Unaccounted ≈ 0 | Mass balance | ☐ | ☐ |
| REQ-76 | §TBC | Backward trace from destruction to every contributing recovery | lineage edges | MaterialMovement | Yes | System | — | Terminates; no cycles | Lineage report | ☐ | ☐ |
| REQ-77 | §TBC | Verifier has read-only access to all of the above | role = verifier | User | Yes | RBAC | — | No write permission grants | — | ☐ | ☐ |
| REQ-78 | §TBC | Period cannot be declared ready while blocking issues remain | readiness checks | ReportingPeriod | Yes | System | — | Lock blocked by open blocking exceptions | Readiness | ☐ | ☐ |
| REQ-79 | §TBC | Exportable verification package covering the full dataset | archive contents | — | Yes | Job | All evidence | Package completeness check | Verification package | ☐ | ☐ |

---

## Open policy questions

These map to plan §34 and **must be answered by the project owner**, not by engineering.
Until answered, each is implemented as a configuration point with no default policy baked in.

| # | Question | Blocks | Config key |
|---|---|---|---|
| 1 | Countries in scope for the first pilot | REQ-01 | `project.country` |
| 2 | Is field connectivity reliable enough to require online submission? | Offline strategy | `project.offline_mode` |
| 3 | Who owns and labels cylinders? | REQ-30 | `container.ownership` |
| 4 | Are technicians employees or third parties? | REQ-12 | `technician.engagement_type` |
| 5 | Is recovered quantity measured or estimated in any workflow? | REQ-16 | `project.quantity_basis` |
| 6 | Do all facilities have calibrated scales? | REQ-35 | `tolerance.require_calibration` |
| 7 | Must weighing always be photographed? | REQ-33 | `evidence.weighing_photo` |
| 8 | Will labs enter results directly, or project staff? | REQ-52 | role assignment |
| 9 | Do destruction facilities get platform logins? | REQ-64 | role assignment |
| 10 | Which provenance tier is targeted? | REQ-21 | `project.target_provenance_tier` |
| 11 | Exact tolerance values per check | REQ-34, 38, 62 | `project.tolerances.*` |
| 12 | Approval workflow before records are Accepted | REQ-18/20 | `project.review_policy` |
| 13 | Data retention requirement | REQ-71..74 | `project.retention_years` |
| 14 | Track per-kg technician payments in MVP? | out of scope | — |
| 15 | Operational GHG data inside this system or imported? | out of scope | — |
