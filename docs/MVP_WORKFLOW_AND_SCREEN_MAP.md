# MVP Workflow & Screen Map

**Status:** v1.0
**Implements:** plan §8 (workflows), §16 (information architecture), §33 (role matrix)

---

## 1. Permission vocabulary

Permissions are **actions**, not pages (plan §33). Hiding a button is not access control;
every one of these is checked server-side before the write.

```
project.create      project.configure    period.open        period.lock      period.unlock
recovery.create     recovery.submit      recovery.review    recovery.void
container.create    container.weigh
movement.create     movement.reverse
sample.create       analysis.submit      analysis.accept
shipment.create     shipment.dispatch    shipment.receive
destruction.create  destruction.approve  destruction.lock
exception.assign    exception.resolve
evidence.upload     evidence.read
audit.read          report.export        user.manage
```

## 2. Role → permission matrix

`✓` granted · `~` granted with a constraint (footnoted) · blank denied

| Action | Admin | PM | Technician | Facility | Lab | Destruction | Verifier |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| project.create | ✓ | | | | | | |
| project.configure | ✓ | ~¹ | | | | | |
| period.open | ✓ | ✓ | | | | | |
| period.lock | ✓ | ✓ | | | | | |
| period.unlock | ~² | | | | | | |
| recovery.create | ✓ | ✓ | ✓ | | | | |
| recovery.submit | ✓ | ✓ | ✓ | | | | |
| recovery.review | ✓ | ✓ | | | | | |
| recovery.void | ✓ | ✓ | | | | | |
| container.create | ✓ | ✓ | | ✓ | | | |
| container.weigh | ✓ | | | ✓ | | | |
| movement.create | ✓ | ~³ | | ✓ | | ~⁴ | |
| movement.reverse | ✓ | ✓ | | | | | |
| sample.create | ✓ | ✓ | | ✓ | ✓ | | |
| analysis.submit | ✓ | ~³ | | | ✓ | | |
| analysis.accept | ✓ | ✓ | | | | | |
| shipment.create | ✓ | ✓ | | ✓ | | | |
| shipment.dispatch | ✓ | | | ✓ | | | |
| shipment.receive | ✓ | | | | | ✓ | |
| destruction.create | ✓ | ✓ | | | | ✓ | |
| destruction.approve | ✓ | ✓ | | | | | |
| destruction.lock | ✓ | ✓ | | | | | |
| exception.assign | ✓ | ✓ | | | | | |
| exception.resolve | ✓ | ✓ | | ~⁵ | ~⁵ | | |
| evidence.upload | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | |
| evidence.read | ✓ | ✓ | ~⁶ | ~⁶ | ~⁶ | ~⁶ | ✓ |
| audit.read | ✓ | ✓ | ~⁶ | ~⁶ | ~⁶ | ~⁶ | ✓ |
| report.export | ✓ | ✓ | | | | | ✓ |
| user.manage | ✓ | ~¹ | | | | | |

¹ Project managers configure their own projects only, and cannot change tolerances once a
period is locked.
² Unlocking requires an admin **and** a mandatory reason; it is itself audited as a
material action.
³ Project managers may act where an operator or lab is unavailable, but the audit record
names them, not the absent party.
⁴ Destruction facility users may post only `receipt_at_destruction` and `destruction_feed`.
⁵ Only exceptions assigned to them, and only with resolution type
`accepted_with_justification`.
⁶ Scoped to records within their own organisation.

**The verifier has no write permission anywhere.** That is the point of the role.

---

## 3. State machines

Transitions not listed are rejected.

### Recovery event
```
draft ──submit──▶ submitted ──review──▶ under_review ──▶ accepted
                                              │
                                              ├──▶ rejected ──correct──▶ draft
                                              └──▶ voided
```
`accepted` is the **only** state that posts to the ledger. Once accepted, changes require
`recovery.void` plus a new record.

### Material event
```
draft ──post──▶ posted ──reverse──▶ (new correction event; original stays posted)
                   └──void──▶ voided   (admin only, mandatory reason)
```

### Sample
```
created ──▶ collected ──▶ in_transit ──▶ at_lab ──▶ analysed ──▶ accepted
                                                          └──▶ rejected
```

### Shipment
```
draft ──dispatch──▶ in_transit ──receive──▶ received ──▶ closed
```
Dispatch marks its containers `dispatched`; they cannot be sourced at origin while in
transit (REQ, plan §8.9).

### Destruction event
```
draft ──▶ pending_certificate ──▶ approved ──lock──▶ locked
```
`approved` requires: certificate attached, accepted lab analysis linked, facility permit
valid at the destruction date, and `destroyed ≤ eligible ≤ feed`.

### Reporting period
```
open ──▶ under_review ──lock──▶ locked ──▶ submitted ──▶ verified
              ▲                    │
              └────unlock (admin)──┘
```
`lock` is refused while any exception of severity `material` or `blocking` is unresolved.

---

## 4. Core workflows → screens

### W1 · Project setup — Admin
`/dashboard/projects` → `/dashboard/configuration` → `/dashboard/reporting-periods`

Create project → select methodology + version → set country and proponent → assign PM →
add partner organisations → add facilities and labs → create first reporting period →
set tolerances and evidence rules → activate.

**Exit:** inactive projects reject production transactions; every transaction has a project.

### W2 · Technician onboarding — Admin
`/dashboard/users`
Create technician → link organisation → record certification and expiry → grant project
membership → issue login.

**Exit:** suspended technicians cannot submit; identity is permanently recorded on events.

### W3 · Container registration — Facility operator
`/dashboard/containers` → register

Create container → system generates code + opaque QR token → record tare weight → print
label → activate.

**Exit:** QR globally unique; duplicates blocked; capacity enforced on receipt.

### W4 · Recovery capture — Technician *(mobile)*
`/dashboard/recoveries/new` — six guided steps

| Step | Screen | Captures |
|---|---|---|
| 1 | Site | GPS auto-captured, nearby sites listed |
| 2 | Equipment | scan QR or register new + nameplate photo |
| 3 | Cylinder | scan destination, shows available capacity |
| 4 | Recovery | quantity, activity, reason, reuse declaration |
| 5 | Evidence | equipment + nameplate photos (required by config) |
| 6 | Attestation | versioned declaration, signature, review, submit |

Then: `/dashboard/recoveries/[ref]` for PM review → accept → **ledger posting**.

**Exit:** a technician completes a recovery end to end and a PM reviews it.

### W5 · Facility receipt — Facility operator
`/dashboard/containers/[code]`
Scan cylinder → view expected contents from declared recoveries → record gross weight →
confirm tare → net computed → compare expected vs measured → variance above tolerance
raises an exception → accept into inventory.

**Exit:** receipt weight never silently overwrites recovery quantities.

### W6 · Transfer & consolidation — Facility operator
`/dashboard/movements/new`
Scan sources → scan destination → enter quantities → record loss → live reconciliation →
post. Out-of-tolerance variance forces an explicit choice: correct weights, record approved
loss, or raise an exception.

**Exit:** all of §3.1's rules enforced server-side; concurrent transfers cannot overdraw.

### W7 · Sampling & laboratory — Facility operator, Lab
`/dashboard/samples` → `/dashboard/samples/[ref]`
Sample container → seal → dispatch to lab → lab enters composition rows + report → QA
accepts.

**Exit:** accepted composition ties unambiguously to the physical material.

### W8 · Shipment & destruction — Facility, Destruction facility, PM
`/dashboard/shipments/new` → `/dashboard/destruction/[ref]`
Create shipment → add containers with dispatch weights → upload transport document →
dispatch → destination records receipt weights → variance check → create destruction event
→ link lab analysis → compute eligible → record destroyed → upload certificate → approve →
lock.

**Exit:** complete physical chain from recovery to destruction.

### W9 · Exception resolution — PM
`/dashboard/exceptions` → `/dashboard/exceptions/[ref]`
Four resolution types: correct source record · approved loss · accepted with justification ·
void transaction. All require a substantive reason, recorded permanently.

### W10 · Period close & verification — PM, Verifier
`/dashboard/reporting-periods` → `/dashboard/reports`
Run readiness check → resolve blockers → lock period → generate verification package.
Verifier enters at `/dashboard/destruction/[ref]` → **View chain of custody** → backward
trace to every contributing recovery and its evidence.

**Exit:** a reviewer with no database access verifies a destruction batch through the UI
and the exported package.

---

## 5. Screen inventory

`○` built (UI only) · `◐` built, needs wiring · `☐` not built

| Screen | Route | Status | Primary role |
|---|---|:--:|---|
| Dashboard | `/dashboard` | ◐ | all |
| Recovery register | `/dashboard/recoveries` | ◐ | PM |
| Recovery detail | `/dashboard/recoveries/[ref]` | ◐ | PM |
| New recovery (mobile) | `/dashboard/recoveries/new` | ◐ | Technician |
| Container register | `/dashboard/containers` | ◐ | Facility |
| Container detail + lineage | `/dashboard/containers/[code]` | ◐ | Facility, Verifier |
| Movement register | `/dashboard/movements` | ◐ | Facility |
| Movement detail | `/dashboard/movements/[ref]` | ◐ | Facility |
| Transfer builder | `/dashboard/movements/new` | ◐ | Facility |
| Samples | `/dashboard/samples`, `/[ref]` | ◐ | Lab |
| Shipments | `/dashboard/shipments`, `/[ref]` | ◐ | Facility |
| Destruction | `/dashboard/destruction`, `/[ref]` | ◐ | PM, Verifier |
| Exceptions | `/dashboard/exceptions`, `/[ref]` | ◐ | PM |
| Evidence index | `/dashboard/evidence` | ◐ | all |
| Reporting periods | `/dashboard/reporting-periods` | ◐ | PM |
| Mass balance | `/dashboard/mass-balance` | ◐ | PM, Verifier |
| Chain of custody | `/dashboard/chain-of-custody` | ◐ | Verifier |
| Reports & exports | `/dashboard/reports` | ◐ | PM, Verifier |
| Admin: projects/locations/orgs/users/config | `/dashboard/*` | ◐ | Admin |
| Audit log | `/dashboard/audit` | ◐ | Admin, Verifier |
| Facility receipt | `/dashboard/containers/[code]/receive` | ☐ | Facility |
| Container registration | `/dashboard/containers/new` | ☐ | Facility |
| Shipment builder | `/dashboard/shipments/new` | ☐ | Facility |
| Destruction builder | `/dashboard/destruction/new` | ☐ | PM |
| Sample registration | `/dashboard/samples/new` | ☐ | Facility |
| Lab result entry | `/dashboard/samples/[ref]/analysis` | ☐ | Lab |

Every `◐` renders from the seeded in-memory module and must be repointed at the database.

---

## 6. Verifier experience

Auditors get a **read-only** navigation set (spec §24): Overview, Recoveries, Chain of
Custody, Mass Balance, Samples, Destruction, Evidence, Exceptions, Audit Log, Exports.

They must not see operational action buttons, configuration, or user administration. This
is enforced by permission checks, not by conditional rendering alone — the routes reject
writes regardless of what the UI offers.

Their home screen answers one question: **can I trust this reporting period?**
