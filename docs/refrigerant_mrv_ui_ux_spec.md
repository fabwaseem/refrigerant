# Refrigerant MRV Platform
## UI/UX Design Specification

**Document status:** MVP UI/UX Specification  
**Version:** 1.0  
**Date:** 13 August 2026  
**Purpose:** Define the user experience and interface structure for a refrigerant MRV and chain-of-custody platform aligned with the operational requirements of recovery, inventory, transfer, sampling, destruction, mass balance, evidence, and verification.

---

# 1. Design Objective

The UI should feel like a serious operational traceability platform rather than a generic SaaS dashboard.

The product should be designed around three distinct experiences:

1. Field technician mobile UI
2. Operations / project management desktop UI
3. Auditor / verifier read-only UI

The interface should consistently reinforce four questions:

```text
WHAT happened?

WHERE is the material now?

DOES the quantity reconcile?

CAN we prove it?
```

The strongest UX focus should be on:

- chain of custody;
- material lineage;
- mass balance;
- evidence;
- exceptions;
- verification readiness.

The product should not prioritize decorative analytics over operational control.

---

# 2. Overall Design Direction

## 2.1 Visual Style

Preferred characteristics:

- clean;
- industrial;
- operational;
- professional;
- high information density on desktop;
- simple mobile workflows;
- restrained use of colour;
- strong typography;
- clear hierarchy;
- minimal visual clutter;
- strong exception visibility;
- clear evidence status;
- precise quantity presentation.

Avoid:

- excessive card layouts;
- oversized KPI widgets;
- decorative gradients;
- generic startup-style dashboards;
- excessive animation;
- hidden navigation;
- visually dense mobile screens;
- unnecessary charts;
- uncontrolled free-text input.

The visual language should communicate:

```text
Traceability
→ Evidence
→ Reconciliation
→ Verification
```

---

# 3. Main Desktop Navigation

Recommended main navigation:

```text
Logo / Project Selector

Dashboard

OPERATIONS
Recoveries
Containers
Movements
Samples & Labs
Shipments
Destruction

CONTROL
Exceptions
Evidence
Reporting Periods

REPORTING
Mass Balance
Chain of Custody
Reports

ADMIN
Projects
Locations
Organisations
Users
Configuration
Audit Log
```

## 3.1 Top Bar

```text
[Project: UAE Refrigerant Recovery Pilot ▼]

Search...

Notifications    Help    User ▼
```

The project selector should always remain visible because nearly all operational records belong to a project.

---

# 4. Dashboard

The dashboard should answer:

> What is happening, what quantity do we have, and what requires attention?

Avoid turning the dashboard into a collection of unrelated metrics.

## 4.1 Header

```text
UAE Refrigerant Recovery Pilot

Reporting Period: Jan 2026 – Jun 2026
Status: ACTIVE

[New Recovery] [Scan Container] [Create Transfer]
```

## 4.2 Primary Operational Metrics

Use one horizontal row:

```text
Recovered
12,840 kg

In Inventory
4,260 kg

In Transit
1,820 kg

Destroyed
6,510 kg

Unreconciled
250 kg
```

If unreconciled quantity is non-zero, it should be visually prominent.

## 4.3 Material Flow

Main operational visualization:

```text
RECOVERED
12,840 kg

     ↓

COLLECTED
12,730 kg
-110 kg difference

     ↓

AGGREGATED
11,950 kg

     ↓

SHIPPED
8,410 kg

     ↓

RECEIVED
8,380 kg

     ↓

DESTROYED
6,510 kg
```

This should give management an immediate view of the physical material lifecycle.

## 4.4 Exceptions Panel

```text
Requires Attention                                  View all →

HIGH
Shipment SH-004
Dispatch vs receipt discrepancy: 82 kg

HIGH
Container C-0092
Unexplained inventory loss: 4.8 kg

MEDIUM
Recovery R-0281
Missing equipment nameplate photo

MEDIUM
Sample S-018
Lab analysis pending
```

## 4.5 Verification Readiness

```text
Verification Readiness
87%

✓ 294 / 302 recoveries complete
✓ All destruction facilities approved
✓ Mass balance reconciled for 4 batches
! 8 missing evidence items
! 2 material exceptions unresolved
```

---

# 5. Recovery Register

The recovery register should behave like a high-quality operational table.

```text
Recoveries                                      [+ New Recovery]

Search...

Filters:
Date | Technician | Location | Refrigerant | Status | Evidence | Exceptions

---------------------------------------------------------------------------
ID       Date       Location      Tech       Gas     Qty     Container   Status
R-0291   13 Aug     Dubai         Ahmed      R134a   5.2kg   C-0081      Accepted
R-0290   13 Aug     Sharjah       Bilal      R22     7.8kg   C-0092      Review
R-0289   12 Aug     Abu Dhabi     Ahmed      R410A   4.3kg   C-0081      Accepted
```

Required table capabilities:

- sorting;
- filtering;
- search;
- export;
- saved views later;
- column customization later.

Clicking a recovery should open a dedicated record detail page, not a popup.

---

# 6. Recovery Detail Page

## 6.1 Header

```text
← Recoveries

Recovery R-0291                         ACCEPTED

13 August 2026 • 10:42 AM
Dubai Mall HVAC Facility

[View Evidence] [More ▼]
```

Recommended layout: two columns.

## 6.2 Left Column: Recovery Information

```text
RECOVERY

Refrigerant
R134a

Quantity
5.2 kg

Container
C-0081

Technician
Ahmed Khan

Recovery type
Decommissioning
```

## 6.3 Equipment Section

```text
SOURCE EQUIPMENT

Equipment ID       EQ-00421
Type               Split AC
Manufacturer       Daikin
Model              XYZ
Serial             998221
Nameplate Gas      R134a
Charge             6.0 kg
```

## 6.4 Right Column: Evidence

```text
EVIDENCE

✓ Equipment photo
[thumbnail]

✓ Nameplate photo
[thumbnail]

✓ Technician attestation
Signed 13 Aug 2026, 10:47

✓ GPS
25.1972, 55.2744
```

## 6.5 Activity Timeline

```text
ACTIVITY

10:42 Recovery created by Ahmed Khan
10:47 Technician attestation signed
11:03 Submitted
14:20 Accepted by Project Manager
```

---

# 7. Field Technician Mobile UX

The field workflow should be dramatically simpler than the desktop experience.

## 7.1 Home Screen

```text
Good morning, Ahmed

UAE Refrigerant Recovery Pilot

[ + NEW RECOVERY ]

[ Scan Cylinder ]

Today's Work
3 recoveries
17.8 kg collected

Pending
1 draft
1 issue
```

## 7.2 Bottom Navigation

```text
Home    Recoveries    Scan    Tasks    Profile
```

Do not expose desktop administration navigation to field users.

---

# 8. New Recovery Mobile Flow

Do not use one large form.

Use a guided workflow.

```text
New Recovery

1 Site
2 Equipment
3 Cylinder
4 Recovery
5 Evidence
6 Confirm
```

---

# 9. Step 1: Site

```text
Where are you?

[Use current location]

Nearby locations:
○ Dubai Mall HVAC Facility
○ Site 0084
○ Create new location
```

GPS should be captured automatically where available.

---

# 10. Step 2: Equipment

```text
Select Equipment

[ Scan Equipment QR ]

Recent equipment

EQ-00421
Daikin Split AC
Serial 998221

[ + Add New Equipment ]
```

If adding new equipment:

```text
Equipment Type
[Split AC ▼]

Manufacturer
[Daikin]

Model
[...]

Serial number
[...]

Refrigerant
[R134a ▼]

Nameplate charge
[6.0] kg

[Take Nameplate Photo]
```

Camera capture should be directly embedded.

---

# 11. Step 3: Select Cylinder

```text
Scan Receiving Cylinder

[ CAMERA AREA ]

or

Enter container code
[ C-________ ]
```

After scan:

```text
C-0081

Recovery Cylinder

Current contents
14.2 kg

Available capacity
35.8 kg

Status
Available

[Use This Cylinder]
```

The system should clearly prevent selection of invalid or unavailable containers.

---

# 12. Step 4: Record Recovery

Keep the form compact.

```text
Refrigerant
R134a

Quantity Recovered
[ 5.20 ] kg

Activity
○ Service
● Decommissioning

Reason
[Equipment replacement ▼]

Was the recovered refrigerant reused onsite?
○ Yes
● No
```

Compliance questions should appear only when relevant.

---

# 13. Step 5: Evidence Capture

```text
Evidence

Equipment Photo
✓ Added

Nameplate
✓ Added

Recovery Setup
[Add Photo] Optional

Other Document
[Upload]
```

Show image thumbnails immediately after capture.

---

# 14. Step 6: Attestation & Confirmation

```text
Technician Declaration

I confirm that the information recorded for this recovery is accurate...

[View full declaration]

☑ I confirm the above declaration

[Sign]
```

Then:

```text
Review

Site
Dubai Mall HVAC Facility

Equipment
Daikin Split AC / 998221

Cylinder
C-0081

Gas
R134a

Quantity
5.2 kg

Evidence
2 files

[Submit Recovery]
```

---

# 15. Container Register

This should be one of the main operational screens.

```text
Containers                                      [+ Register Container]

Search / Scan container

Filters:
Status | Location | Type | Gas | Capacity | Exception

----------------------------------------------------------------------
Container   Type        Location    Gas     Balance  Capacity   Status
C-0081      Cylinder    Dubai       R134a   19.4kg   50kg       Active
C-0092      Cylinder    Sharjah     R22     42.2kg   50kg       Exception
T-0004      Tank        Facility A  Mixed   388kg    500kg      Sampled
```

---

# 16. Container Detail Page

## 16.1 Header

```text
C-0081                         ACTIVE

Recovery Cylinder
Current location: Aggregation Facility A

Current Balance
19.4 kg

Capacity
50 kg

[Transfer] [Weigh] [Move] [Report Issue]
```

## 16.2 Tabs

```text
Overview | Contents | Movements | Lineage | Evidence | Audit
```

## 16.3 Overview

```text
CONTAINER

Serial             CYL-10288
Tare Weight        12.2 kg
Current Gross      31.6 kg
Calculated Net     19.4 kg

Current Holder
Facility A

Last Weighed
13 Aug 2026 • 12:20 PM
```

## 16.4 Contents

```text
Estimated Composition / Source

R134a       14.2 kg
R410A        5.2 kg
```

If composition is not laboratory confirmed, clearly label:

```text
SOURCE-DECLARED / NOT LAB CONFIRMED
```

---

# 17. Container Lineage UI

This should be a signature capability of the platform.

Use an interactive lineage graph.

```text
                         ┌─ R-0201  4.2kg
                         │
C-0021 ─────── 8.1kg ───┤
                         │
                         └─ R-0209  3.9kg


C-0021 ───────┐
              │
              ├────► T-0004 ─────► Shipment SH-004 ─────► D-001
              │
C-0024 ───────┘
```

Clicking any node should show:

- quantity;
- date;
- evidence;
- source;
- operator;
- transaction details.

Provide controls:

```text
Trace Backward
Trace Forward
```

This view will be particularly important for auditors and verifiers.

---

# 18. Transfer / Consolidation UX

Recommended desktop/tablet workflow:

```text
New Transfer

SOURCE CONTAINERS

[Scan Container]

C-0081
Available: 19.4 kg
Transfer: [ 18.8 ] kg

C-0084
Available: 22.1 kg
Transfer: [ 21.5 ] kg

+ Add source

DESTINATION

[Scan destination]

T-0004
Current: 388.0 kg
Capacity: 500 kg
```

## 18.1 Reconciliation Summary

```text
SUMMARY

Source total       40.3 kg
Destination        40.1 kg
Recorded loss       0.2 kg

Variance             0.0 kg

✓ Reconciled
```

If there is a discrepancy:

```text
⚠ Difference: 1.8 kg

This exceeds project tolerance.

You must:
○ Correct weights
○ Record approved loss
○ Create exception
```

The UX should actively prevent casual imbalance.

---

# 19. Samples & Laboratory

## 19.1 Sample Register

```text
Samples

Sample     Source     Collected      Lab             Status
S-0018     T-0004     12 Aug 2026    SGS Abu Dhabi   Analysed
S-0019     C-0092     13 Aug 2026    Pending         At Lab
```

## 19.2 Sample Detail

```text
Sample S-0018

Source
T-0004

Collected
12 Aug 2026

Analysis
SGS Report 88212

Composition
R134a     92.4%
R32        6.1%
Other      1.5%

Effective GWP
xxxx

[View Lab Report]
```

---

# 20. Shipments

Design shipments as a logistics workflow.

```text
Shipment SH-004

Aggregation Facility A
        ↓
ABC Destruction Facility

Status: RECEIVED

Dispatch
08 Aug • 432.4 kg

Received
09 Aug • 430.8 kg

Difference
1.6 kg

⚠ ABOVE TOLERANCE
```

Container detail table:

```text
Container   Dispatch   Receipt   Difference
T-0004      410.2kg    409.0kg   -1.2kg
C-0088       22.2kg     21.8kg   -0.4kg
```

---

# 21. Destruction Page

```text
Destruction D-001                       LOCKED

Facility
ABC Refrigerant Destruction

Technology
...

Destruction Date
11 Aug 2026

Feed Quantity
430.8 kg

Eligible Quantity
421.6 kg

Destroyed Quantity
421.5 kg

Certificate
✓ Certificate-8821.pdf

[View Chain of Custody]
```

The primary action for a verifier should be:

```text
View Chain of Custody
```

This should open backward tracing from the destruction event.

---

# 22. Exceptions UX

Exceptions must never be buried.

```text
Exceptions

[High 4] [Medium 7] [Low 12] [Resolved]

HIGH

EX-00192
Shipment SH-004

Dispatch vs receipt difference exceeds threshold.

Expected    432.4 kg
Received    430.8 kg
Difference   -1.6 kg

Assigned to:
Project Manager

[Investigate]
```

## 22.1 Exception Detail

```text
Issue
Affected records
Evidence
Discussion / notes
Resolution

Resolution Type:
○ Correct source record
○ Approved loss
○ Accepted with justification
○ Void transaction

Reason
[...]

[Resolve Exception]
```

---

# 23. Reporting Period Page

```text
Reporting Period
01 Jan – 30 Jun 2026

Status
UNDER REVIEW

Verification Readiness
87%
```

Checklist:

```text
RECOVERY
✓ 294 complete
! 8 incomplete

CHAIN OF CUSTODY
✓ All movements traceable

MASS BALANCE
! 2 unresolved discrepancies

LAB
✓ All destruction batches analysed

DESTRUCTION
! 1 certificate outstanding

AUDIT
✓ No unauthorized changes
```

Actions:

```text
[Run Readiness Check]

[Lock Reporting Period]
```

The lock action should remain unavailable while blocking issues are unresolved.

---

# 24. Auditor / Verifier UX

Auditors should receive a simplified read-only interface.

Recommended navigation:

```text
Overview
Recoveries
Chain of Custody
Mass Balance
Samples
Destruction
Evidence
Exceptions
Audit Log
Exports
```

They should not see:

- operational action buttons;
- configuration;
- user administration;
- editing controls.

The auditor home screen should answer:

> Can I trust this reporting period?

---

# 25. Global Search

Search should work across operational entities.

Supported search examples:

```text
C-0081
R-0198
Equipment serial
Technician
Shipment ID
Destruction ID
Sample ID
```

Example result:

```text
C-0081
Container
Facility A

R-0198
Recovery Event
12 Aug 2026

EQ-22991
Equipment
Daikin AC
```

---

# 26. Status System

Use a consistent status language across the application.

## 26.1 Success

- Accepted
- Reconciled
- Verified
- Destroyed

## 26.2 Neutral

- Draft
- In Progress
- In Transit
- At Lab

## 26.3 Warning

- Review
- Missing Evidence
- Pending

## 26.4 Critical

- Exception
- Rejected
- Unreconciled
- Blocked

Do not invent different terminology for the same operational state across different modules.

---

# 27. Colour Usage

Colour should be used as a signal, not decoration.

Suggested conceptual palette:

```text
Primary       Deep navy / graphite
Background    Off-white / very light grey
Text          Near black
Borders       Neutral grey

Success       Green
Warning       Amber
Critical      Red
Information   Blue
```

Do not use the main brand colour as a synonym for success.

---

# 28. Typography

Use:

- clean sans serif;
- compact table typography;
- strong numeric alignment;
- tabular numerals for quantities.

Suggested hierarchy:

```text
Page Title       28–32
Section Header   18–20
Body             14–16
Tables           13–14
Metadata         12–13
```

---

# 29. Form Design Principles

Forms should:

- group related fields;
- hide irrelevant conditional questions;
- auto-fill where possible;
- use controlled master data instead of free text;
- scan IDs instead of requiring typing;
- auto-capture timestamp;
- auto-capture current user;
- auto-capture location where allowed;
- display unit alongside numeric fields;
- autosave drafts where practical.

Bad example:

```text
Location: [________________]
Technician: [______________]
Date: [______]
Container ID: [____________]
```

Better example:

```text
Location
Dubai Mall HVAC Facility
GPS confirmed ✓

Technician
Ahmed Khan
Automatically identified

Time
13 Aug 2026 • 10:42

Container
[Scan QR]
```

---

# 30. Loading & System Feedback

Operational users need certainty.

Every important action should clearly show system state.

Example:

```text
Saving...
Saved ✓
```

For material transactions:

```text
Posting transfer...

✓ Transfer recorded
✓ Inventory updated
✓ Lineage updated
✓ Audit event created
```

Never leave users uncertain about whether a physical transaction was successfully recorded.

---

# 31. Responsive Behaviour

## 31.1 Desktop

Optimized for:

- reconciliation;
- tables;
- review;
- reporting;
- auditor workflows.

## 31.2 Tablet

Optimized for:

- warehouse receiving;
- weighing;
- transfer;
- consolidation.

## 31.3 Mobile

Optimized for:

- recovery;
- scanning;
- photo capture;
- quick lookup;
- field evidence.

Do not simply shrink the desktop interface onto a mobile screen.

---

# 32. Recommended First Screens to Design

Before building the full application, design these eight screens first:

1. Dashboard
2. Mobile New Recovery
3. Recovery Detail
4. Container Register
5. Container Detail + Lineage
6. Transfer / Consolidation
7. Exception Detail
8. Reporting Period / Verification Readiness

If these screens are coherent, most of the application's design language will be established.

---

# 33. Core UX Philosophy

Every screen should make these four questions obvious:

```text
WHAT happened?

WHERE is the material now?

DOES the quantity reconcile?

CAN we prove it?
```

The strongest product differentiation will likely come from:

- container lineage;
- mass balance;
- evidence;
- exception handling;
- verification readiness.

These areas should receive more design attention than decorative dashboards or generic analytics.
