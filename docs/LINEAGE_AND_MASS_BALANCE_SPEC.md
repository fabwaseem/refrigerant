# Lineage & Mass Balance Specification

**Status:** v1.0 — the authoritative description of how quantity and provenance are computed
**Implements:** plan §7 (ledger & lineage), §9 (mass balance engine), §19 (data integrity)

---

## 0. Why this document exists

Everything else in the platform is forms and tables. This is the part that makes the
product defensible: if the ledger arithmetic or the provenance graph is wrong, a polished
UI just presents wrong numbers convincingly.

Two questions must be answerable at any time, for any project, without manual work:

> **Where is the material now, and does it add up?**
> **Where did this destroyed kilogram come from?**

---

## 1. Definitions

| Term | Meaning |
|---|---|
| **Node** | A container, or a terminal account (`RECOVERY_SOURCE`, `DESTROYED`, `LOSS`) |
| **Edge** | One `material_movement` line: a quantity moving between two nodes |
| **Posted** | `material_event.status = 'posted' AND voided_at IS NULL`. Only posted events count |
| **Balance** | Σ inbound edges − Σ outbound edges, for one container |
| **Terminal account** | A virtual node representing mass entering or leaving the container population |

### 1.1 The three terminal accounts

A movement line with a `NULL` end is not an error — it is mass crossing the system
boundary. Naming those boundaries makes conservation checkable:

| Line shape | Terminal account | Meaning |
|---|---|---|
| `source = NULL`, `dest = C` | `RECOVERY_SOURCE` → C | Mass enters from source equipment |
| `source = C`, `dest = NULL`, event = `destruction_feed` | C → `DESTROYED` | Mass consumed by a destruction batch |
| `source = C`, `dest = NULL`, any other event | C → `LOSS` | Recorded loss, leakage or adjustment |

Every kilogram ever recovered sits in exactly one of: a container, `DESTROYED`, or `LOSS`.
That is the conservation invariant in §4.1.

---

## 2. Balance derivation

### 2.1 Rule

> A container's balance is **never stored**. It is the sum of its posted ledger lines.

A cached column may exist for list performance. It is derived data, must be recomputed
from the ledger on demand, and must never be read when validating a transfer.

### 2.2 Query

```sql
CREATE OR REPLACE FUNCTION container_balance(p_container_id uuid)
RETURNS numeric(14,3)
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM(
      CASE WHEN m.destination_container_id = p_container_id THEN  m.quantity ELSE 0 END
    - CASE WHEN m.source_container_id      = p_container_id THEN  m.quantity ELSE 0 END
    - CASE WHEN m.source_container_id      = p_container_id THEN  m.loss_quantity ELSE 0 END
  ), 0)::numeric(14,3)
  FROM material_movement m
  JOIN material_event e ON e.id = m.event_id
  WHERE e.status = 'posted'
    AND e.voided_at IS NULL
    AND (m.source_container_id = p_container_id
      OR m.destination_container_id = p_container_id);
$$;
```

`loss_quantity` is charged to the **source**, because a handling loss is mass that left the
source and never arrived anywhere.

### 2.3 Balance at a point in time

Required for "was this transfer valid when it was made?" and for period-end reporting.
Same query with `AND e.occurred_at <= p_as_of`.

---

## 3. Posting rules

### 3.1 Validation, in order

A `material_event` may only move from `draft` to `posted` if **all** hold:

| # | Rule | Failure |
|---|---|---|
| 1 | Project is `active`; period is `open` or `under_review` | reject |
| 2 | Actor holds `movement.create` on the project | reject (403) |
| 3 | Every line has at least one container end | reject |
| 4 | No line has source = destination | reject |
| 5 | For each source container: `quantity + loss_quantity ≤ balance(source)` | reject |
| 6 | For each destination: resulting balance ≤ `maximum_capacity` | reject or warn per config |
| 7 | Σ source quantities = Σ destination quantities + Σ losses, within tolerance | reject or exception |
| 8 | Destination container is not `closed` or `damaged` | reject |

Rules 5 and 7 are the ones that cannot be expressed as table constraints, because they
need aggregation across other rows. They run **inside** the posting transaction.

### 3.2 Atomicity

Plan §19 requires all-or-nothing. One transaction writes:

```
BEGIN ISOLATION LEVEL SERIALIZABLE;
  1. INSERT material_event                    (status = 'posted')
  2. INSERT material_movement × n
  3. INSERT container_weighing × n            (optional)
  4. re-validate rules 5–7 against committed state
  5. UPDATE container cache columns           (status, location)
  6. INSERT audit_event
  7. INSERT exception × n                     (if variance within warn band)
COMMIT;
```

**`SERIALIZABLE`, not `READ COMMITTED`.** Two operators transferring out of the same
cylinder concurrently would both read a sufficient balance and both commit under the weaker
level, overdrawing the container. Serializable makes one of them fail with a
serialization error, which the service retries once and then surfaces.

This is the single most important line in this document.

### 3.3 Corrections

A posted event is immutable (REQ-40). To correct one:

1. Insert a new `material_event` with `event_type = 'correction'` and
   `reverses_event_id` pointing at the original.
2. Its movement lines are the exact inverse of the original's.
3. Insert the intended replacement event, if any.
4. Both writes carry a mandatory `reason`.

The original event is never touched. The audit trail shows the reversal, not an edit.

---

## 4. Mass balance

### 4.1 The conservation invariant

For a project, at any time:

```
Σ recovered  =  Σ held in containers  +  Σ destroyed  +  Σ losses
```

Rearranged, the number that matters:

```
unaccounted = Σ recovered − (Σ held + Σ destroyed + Σ losses)
```

**`unaccounted` must be zero.** Not "small" — zero, to the precision of the ledger. A
non-zero value means a bug, not a physical discrepancy; physical discrepancies are recorded
as `LOSS` and therefore appear on the right-hand side. Any non-zero result is a blocking
system exception, not an operational one.

### 4.2 Generic scoped balance

For any scope (container, location, partner, batch, period, project):

```
Opening balance
+ Recorded inflows
− Recorded outflows
− Destruction
− Approved losses
± Approved adjustments
= Closing balance
```

Opening balance for a period is the closing balance of the previous period, computed
as-of `period_start`. It is not stored, to avoid two sources of truth.

### 4.3 Discrepancy checks

These compare two *independent measurements* of the same physical quantity. Unlike §4.1,
a non-zero result here is expected and operationally meaningful.

| Check | Compares | Tolerance key |
|---|---|---|
| **Receipt** | Σ declared recoveries into a cylinder vs measured net at facility receipt | `tolerance_receipt_kg` |
| **Transfer** | Σ source quantities vs Σ destination + recorded loss | `tolerance_transfer_kg` |
| **Transport** | Shipment dispatch net vs destination receipt net | `tolerance_shipment_percent` |
| **Destruction** | Eligible feed vs destroyed + residual | `tolerance_transfer_kg` |
| **Composition** | Σ lab component percentages vs 100% | `tolerance_composition_percent` |

### 4.4 Severity

Tolerances are project configuration (plan §9.4) — never hard-coded. Severity is derived
from the magnitude of the variance relative to the configured tolerance `T`:

| Variance | Severity | Effect |
|---|---|---|
| `≤ T` | informational | recorded, no exception |
| `> T` and `≤ 2T` | warning | exception raised, period may still lock |
| `> 2T` and `≤ 5T` | material | exception raised, **blocks period lock** |
| `> 5T` | blocking | exception raised, blocks lock **and** blocks the transaction |

The `2T`/`5T` multipliers are themselves defaults and belong in `project_config` once the
project owner answers policy question 11.

---

## 5. Lineage

### 5.1 Model

The ledger *is* the lineage graph. No separate structure is maintained, because a
denormalised lineage table can drift from the ledger and then the two disagree with no
tiebreaker.

- **Nodes:** containers + terminal accounts
- **Edges:** posted movement lines, each carrying a quantity and a timestamp

The graph is a **DAG in time**: an edge always points from an earlier state to a later one.
Cycles are impossible because `occurred_at` strictly increases along any path — the same
container may appear twice in a chain (`T1 → T2 → T1`) but never at the same instant, so the
time-ordered graph remains acyclic.

### 5.2 Backward trace — "what contributed to this?"

The verifier's question. Depth-first walk upstream from a node:

```
trace_backward(node, quantity, visited):
    for each posted edge E where E.destination = node:
        contribution = quantity × (E.quantity / total_inbound(node))
        emit edge (E.source → node, contribution)
        if E.source is a container and E.source not in visited:
            trace_backward(E.source, contribution, visited ∪ {node})
        if E.source is RECOVERY_SOURCE:
            emit the recovery event as a leaf
```

Guarded by a depth limit (default 32) and a visited set. Both are belt-and-braces: the
time-ordering already guarantees termination.

### 5.3 Forward trace — "where did this end up?"

The mirror image, following `E.source = node` downstream, terminating at `DESTROYED`,
`LOSS`, or a container with a remaining balance.

### 5.4 Proportional allocation

When containers are mixed, contributions are apportioned by mass fraction (plan §7.4/§7.5).

**Mixing.** Cylinder A contributes 8 kg and B contributes 12 kg into tank T (20 kg). T is
40% A, 60% B.

**Splitting.** T (20 kg, the mixture above) sends 5 kg to C. Absent a more specific
allocation, C inherits the mixture proportionally: 2 kg from A, 3 kg from B.

**Formula.** For destination `d` receiving `q` from a source with inbound total `I`:

```
contribution(ancestor) = q × (edge_quantity / I) × contribution_fraction(ancestor, source)
```

Composition is apportioned the same way, which is how a container's estimated species
breakdown is produced before laboratory confirmation.

> **Limitation, stated plainly.** Proportional allocation is an *assumption*, not a
> measurement. Real refrigerant is not perfectly mixed, and drawing 5 kg off a tank does not
> guarantee a representative 40/60 split. This is why laboratory analysis of the actual
> destroyed batch supersedes apportioned composition for eligibility (REQ-55), and why any
> container whose composition is apportioned rather than measured is labelled
> **SOURCE-DECLARED / NOT LAB CONFIRMED** in the UI. Where a project needs a different
> allocation policy, it is recorded explicitly on the movement rather than inferred.

### 5.5 Performance

Recursive traversal in application code is N+1 queries. The implementation uses a single
recursive CTE:

```sql
WITH RECURSIVE lineage AS (
  SELECT m.source_container_id, m.destination_container_id, m.quantity, e.occurred_at, 1 AS depth
  FROM material_movement m JOIN material_event e ON e.id = m.event_id
  WHERE m.destination_container_id = $1 AND e.status = 'posted' AND e.voided_at IS NULL
  UNION ALL
  SELECT m.source_container_id, m.destination_container_id, m.quantity, e.occurred_at, l.depth + 1
  FROM material_movement m
  JOIN material_event e ON e.id = m.event_id
  JOIN lineage l ON m.destination_container_id = l.source_container_id
  WHERE e.status = 'posted' AND e.voided_at IS NULL AND l.depth < 32
)
SELECT * FROM lineage;
```

Indexes required: `material_movement(destination_container_id)`,
`material_movement(source_container_id)`, `material_event(status, voided_at)`.

---

## 6. Required tests

These are the acceptance tests for the ledger. Scenarios A–E come from plan §24.3.

| # | Scenario | Asserts |
|---|---|---|
| L-01 | R1 → C1 → D1 | simple path traces end to end |
| L-02 | R1→C1, R2→C2, C1+C2→T1, T1→D1 | multi-source consolidation preserves both ancestors |
| L-03 | R1/R2→C1, R3→C2, C1+C2→T1, T1→T2, T2→D1 | multi-stage lineage survives an intermediate hop |
| L-04 | C1→T1, T1→C2+C3, C2→D1, C3→D2 | split apportions ancestry proportionally |
| L-05 | Deliberate loss beyond tolerance | blocking exception raised, period lock refused |
| L-06 | Transfer exceeding source balance | rejected, nothing written |
| L-07 | Source = destination | rejected |
| L-08 | Destination over capacity | rejected or warned per config |
| L-09 | Two concurrent transfers from one cylinder | one fails; container never overdrawn |
| L-10 | Correction of a posted event | original intact, reversal recorded, balance right |
| L-11 | Balance as-of a past timestamp | matches the balance at that moment |
| L-12 | Project conservation invariant | `unaccounted = 0` after every scenario above |
| L-13 | Partial transfer | remainder stays in source |
| L-14 | Lineage on a 32-deep chain | terminates within the depth limit |

L-09 and L-12 are the two that would be easiest to skip and worst to get wrong.
