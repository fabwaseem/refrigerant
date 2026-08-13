# Cryolith — Refrigerant MRV & Chain of Custody

UI implementation of the refrigerant recovery and destruction MRV platform specified in
[`docs/`](docs). Built against the Isometric HFC & ODS Recovery and Destruction Protocol v1.0
workflow.

```bash
pnpm install
pnpm dev          # http://localhost:3333
```

```bash
pnpm verify       # typecheck + ledger self-checks + lint
```

---

## What this is

A complete, navigable front end: marketing site, authentication, and a 20-screen operational
dashboard driven by a seeded pilot dataset.

**It is a UI build.** There is no database, no API, and no auth backend. Form submissions
simulate a round trip and redirect. See [Not yet built](#not-yet-built).

## Scope note

The MVP plan (`docs/refrigerant_mrv_mvp_complete_plan.md` §Important Constraint) states that
screens should not be built until the requirements matrix, ERD, state model, lineage model and
mass-balance rules are reviewed. That sequencing was deliberately inverted here at the client's
direction. The consequence is managed rather than ignored:

- the domain model lives in [`src/lib/domain.ts`](src/lib/domain.ts), shaped the way the
  eventual database will be, so replacing the seed module with real queries is a data-source
  change rather than a UI rewrite;
- the ledger invariants the plan calls non-negotiable are asserted in
  [`src/lib/data.check.ts`](src/lib/data.check.ts) and run in `pnpm verify`.

---

## The central design commitment

**A container balance is never stored. It is derived from the movement ledger.**

Plan §7.1 and §28 forbid representing inventory as a mutable quantity field. The seed data is
therefore *events*, and every quantity in the UI — dashboard metrics, the material-flow chain,
container balances, mass balance, composition — is computed from those events at read time via
[`containerLedger`](src/lib/data.ts) and `containerBalance`.

The seed movements are themselves posted through a running-balance builder, which makes it
structurally impossible for the demo data to contain a transfer exceeding its source balance —
the same invariant the server will enforce in production.

### Ledger self-checks

`pnpm check:ledger` asserts 15 invariants against the seeded dataset, including:

| Invariant | Why it matters |
|---|---|
| No container holds a negative balance | Physical impossibility |
| No movement removes more than the source held *at that time* | Chronological replay, not just final state |
| Every movement conserves mass: sources = destinations + loss | Plan §8.6 |
| A destruction feed consumes its source entirely into a batch | Terminal accounting |
| Balance equals the sum of its own ledger lines | The derivation is self-consistent |
| Project-wide mass is conserved across every account | Nothing vanishes |
| A destruction batch traces back to its original recoveries | Plan §7.2 backward trace |
| Every exception points at a record that exists | Referential integrity |
| Evidence gaps match the exceptions that report them | The queue and the data agree |

These caught two real defects during the build: a destruction feed being wrongly asserted as a
loss, and exceptions referencing recovery IDs outside the generated range.

---

## Design direction

The two source documents pull in opposite directions, and the split is deliberate:

| Surface | Treatment |
|---|---|
| Landing, auth | Full agency treatment — deep-black canvas, editorial split, double-bezel cards, spring motion |
| Dashboard | **Precision-industrial.** Dense tables, tabular numerals, hairline rules, colour strictly as signal |

The UI/UX spec (§2.1) explicitly bans decorative gradients, oversized KPI widgets and
generic startup dashboards. Inside the product, "premium" means legibility of quantity and
state — not ornament.

- **Status vocabulary** is centralised in [`status-badge.tsx`](src/components/status-badge.tsx).
  Spec §26 requires one status language across all modules; registering every status in one map
  makes that mechanically enforceable.
- **Quantities** are formatted in exactly one place ([`format.ts`](src/lib/format.ts)) and always
  carry their unit.
- **Motion** is transform/opacity only, with custom easing; scroll reveals use `IntersectionObserver`
  and honour `prefers-reduced-motion`.

---

## Screens

**Marketing / auth** — landing, sign in, request access, reset password.

**Dashboard** — operational metrics, derived material-flow chain, exception queue, verification
readiness, container inventory, recent activity.

**Operations** — recovery register + detail, guided mobile recovery capture (6 steps), container
register + detail (overview / contents / ledger / lineage / evidence / audit), movement register +
detail, transfer & consolidation builder, samples + lab analysis, shipments, destruction.

**Control** — exceptions + resolution workflow, evidence index, reporting periods with readiness
gating.

**Reporting** — mass balance, chain of custody, report exports.

**Admin** — projects, locations, organisations, users + role-permission matrix, configuration.

Registers share one `DataTable` (sort, multi-facet filter, search, CSV export) so the interaction
model is identical everywhere.

---

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · shadcn/ui (Base UI) · TanStack Table v8 ·
React Flow + dagre (lineage graph) · react-hook-form + zod · motion · sonner

> TanStack Table was pinned to v8. v9 is a rewrite with a different API; v8 is the stable,
> documented version.

---

## Known limitation

**The lineage graph's edges could not be visually verified in this environment.** The graph
computes and passes all 26 edges to React Flow correctly (asserted by the ledger checks), but
React Flow draws edges only after a `ResizeObserver` measures node handle bounds, and the
headless browser pane available here never composites frames. A stock two-node React Flow example
reproduces the same behaviour in the same environment, which isolates it to the environment
rather than this code — but it has not been confirmed in a real browser. **Please open
`/dashboard/containers/T-0004` → Lineage and confirm the edges draw.**

---

## Not yet built

Everything behind the UI. In rough dependency order:

1. **The four Phase-0 artifacts** the plan requires — requirements matrix, ERD, lineage &
   mass-balance spec, workflow/screen map.
2. **Postgres schema + migrations**, mirroring `src/lib/domain.ts`.
3. **Server-side domain logic** — the transfer/destruction validation currently living in the
   transfer builder and recovery wizard is UI feedback only and must be re-implemented
   authoritatively server-side. Ledger writes must be atomic.
4. **Auth, RBAC and project scoping** — the role-permission matrix on `/dashboard/users` is
   presentational.
5. **Object storage for evidence** — the evidence list renders metadata and checksums; no files
   are stored or served, and no thumbnails are faked.
6. **Real exports** — the `DataTable` CSV export is live and works; the report and verification-package
   buttons on `/dashboard/reports` are not wired.
7. **QR generation and scanning**; offline capture queue.
