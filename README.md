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

## Design system

Nothing here is stock shadcn. The primitives were kept for their behaviour and accessibility;
their entire visual layer was replaced. The system lives in
[`globals.css`](src/app/globals.css).

### Type

| Role | Face | Where |
|---|---|---|
| Display | **Urbanist** | Every heading, with optical tracking that tightens as size grows (−0.018em → −0.032em) |
| Interface | **DM Sans** | Body and controls — holds up at the 11–13px this product lives at |
| Measurement | **DM Mono** | Every quantity, reference, column header and eyebrow |

Putting identifiers and masses in mono is a functional choice, not a stylistic one: this
product is read in columns, and tabular figures make a wrong number look wrong.

### Surface model

Depth comes from a **surface ladder** (`--surface-1/2/3`) plus hairlines, not from stacking
shadows on identical greys:

- **Raised** (panels, active tabs, primary buttons) — hairline border, lit top bevel
  (`--bevel`), and a *layered* ambient shadow (`--elevation-1/2/3`, three stops each). No
  single harsh `shadow-md` anywhere.
- **Recessed** (inputs, selects, tab tracks, textareas) — stepped-down surface with an inner
  shadow, so a field reads as something you put a value *into*.
- **Radius** is a deliberate scale off `--radius: 0.7rem` — 8px on controls, 16px on panels.

### Colour

A cold-chain **teal accent** (`--brand`) carries interaction, focus and identity — deliberately
distinct from the success green, because spec §27 forbids using the brand colour as a synonym
for success. It appears as the sidebar's active-item marker, the focus halo, checkbox fill and
table row marker.

Everything else obeys the operational palette: success / warning / critical / info, used only
as signal.

### Other invariants

- **Status vocabulary** is centralised in [`status-badge.tsx`](src/components/status-badge.tsx).
  Spec §26 requires one status language across all modules; registering every status in one map
  makes that mechanically enforceable.
- **Quantities** are formatted in exactly one place ([`format.ts`](src/lib/format.ts)) and always
  carry their unit.
- **Motion** is transform/opacity only on a single spring curve
  (`cubic-bezier(0.32, 0.72, 0, 1)`); scroll reveals use `IntersectionObserver` and honour
  `prefers-reduced-motion`.
- **Focus** is one treatment product-wide: a brand-tinted halo offset outside the control, so
  it never shifts layout.

The landing and auth pages run the same system inverted onto a near-black canvas with an
editorial split and double-bezel cards. Inside the dashboard, "premium" means legibility of
quantity and state — the UI/UX spec (§2.1) explicitly bans decorative gradients, oversized KPI
widgets and generic startup dashboards.

> **Tailwind v4 note:** `rounded-[--radius-md]` is *not* valid arbitrary-value syntax — it
> silently computes to `0px`. Use the theme scale (`rounded-md`). Likewise, an `oklch()` with a
> `/` alpha inside an arbitrary shadow fails to parse; those are declared as tokens
> (`--inset-well`, `--focus-brand`) and referenced with `shadow-[var(--…)]`.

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
