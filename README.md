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

## Database setup

Local PostgreSQL 18, no Docker. One-time setup:

**1. Create the role and database.** Open `scripts/setup-db.sql`, change
`change_me_now` to a password of your choosing, then run it as the superuser:

```bash
psql -U postgres -f scripts/setup-db.sql
```

**2. Create `.env.local`** from the template and fill in that same password:

```bash
cp .env.example .env.local
```

`BETTER_AUTH_SECRET` and `STORAGE_SIGNING_SECRET` each need a random value:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**3. Migrate and seed:**

```bash
pnpm db:migrate && pnpm db:seed && pnpm test:db
```

`db:migrate` applies the generated schema **and** the hand-written integrity guards in
`drizzle/guards/` — triggers, the non-overlapping-period EXCLUDE constraint, and the
balance/lineage functions. Drizzle cannot express those, and they are the difference
between an application that tries not to corrupt the ledger and a database that refuses
to let it.

Seeded accounts all use the password printed at the end of the seed run. Sign in as
`layla.hassan@meridian.ae` (project manager) or `auditor@vantage.co.uk` (read-only
verifier) to see the role differences.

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

## Phase status

| Phase | Scope | State |
|---|---|---|
| 0 | Requirements matrix, data model, lineage/mass-balance spec, workflow map | ✅ done |
| 1 | Schema, migrations, auth, RBAC, audit, evidence storage | ✅ done — 28 tests |
| 2 | Ledger posting primitive, recovery service | ✅ done — 25 tests |
| 2 | Auth, RBAC and recovery screens wired to the database | ✅ done |
| 3 | Inventory, receipt, transfer/consolidation, split, lineage engine | ✅ done — 34 tests |
| 3 | Container & movement screens wired to the database | ✅ done |
| 4 | Sampling, laboratory analysis & QA, screens wired | ✅ done — 26 tests |
| 5 | Shipment, destruction, approval & lock, screens wired | ✅ done — 24 tests |
| 6 | Mass balance, exceptions, period close & lock, screens wired | ✅ done — 26 tests |
| 7 | Reports, verification package, chain of custody | ✅ done — 18 tests |
| 8 | Hardening — integration, permissions, preflight, pilot dataset | ✅ done — 20 tests |
| 9 | Administration — onboarding, master data, the seeded module retired | ✅ done — 29 tests |

```bash
pnpm test:all         # Phases 1–9: 28+25+34+26+24+26+18+20+29 = 230, real database
pnpm preflight        # pre-pilot security and integrity checks
pnpm db:pilot         # the §25 pilot dataset, built through the services
pnpm db:clean-tests   # removes fixtures left by a crashed test run
pnpm demo:recovery    # drives one recovery through the real workflow end to end
```

`demo:recovery` creates, submits and accepts a recovery **through the services**, so
the resulting rows have passed the same validation a real submission would. A demo that
inserted rows directly would prove nothing about whether the workflow works.

### What the database enforces on its own

19 CHECK constraints plus hand-written guards in `drizzle/guards/`:

- `audit_event` rejects UPDATE and DELETE outright
- posted `material_event` rows reject deletion and substantive edits; voiding needs a reason
- movement lines of a posted event are immutable
- locked destruction events reject edits
- reporting periods cannot overlap within a project (GiST EXCLUDE)
- `container_balance()`, `project_unaccounted_mass()` and `container_lineage_upstream()`
  compute in SQL `numeric`

### Where reconciliation lives

The ledger primitive **cannot express an unbalanced event** — a movement line debits its
source `quantity + loss` and credits its destination `quantity`, so inputs always equal
outputs plus losses by construction. There is nothing to validate there.

Reconciliation therefore lives in `src/server/movements.ts`, because only there do two
independent measurements exist: what the operator says left the sources, and what the
destination scale actually read. The gap between them is apportioned back across the
sources by mass fraction, so a shortfall is each cylinder's own share rather than all of
it landing on the first one.

Severity comes from how far the variance exceeds the *configured* tolerance:

| Variance | Severity | Effect |
|---|---|---|
| ≤ T | informational | recorded as loss, no exception |
| ≤ 2T | warning | exception raised, period may still lock |
| ≤ 5T | material | exception raised, **blocks period lock** |
| > 5T | blocking | **transaction refused** |

The multipliers are themselves columns in `project_config`. Plan §9.4 is explicit that a
single universal percentage must not be hard-coded.

### Lineage

The ledger **is** the graph — no denormalised lineage table exists, because a second
structure can drift from the movement rows and then the two disagree with no tiebreaker.

Backward trace apportions by mass fraction: draw 8 kg from a tank filled 40/60 from two
cylinders and it attributes 3.2 kg and 4.8 kg, not 8 kg of whichever arrived first.

That proportional split is an **assumption, not a measurement** — real refrigerant is not
perfectly mixed. It is why laboratory analysis of the destroyed batch supersedes it for
eligibility, and why apportioned composition is labelled SOURCE-DECLARED in the UI.

### A note on the test teardown

Teardown bypasses the append-only guards using `SET session_replication_role = replica`,
which is **session-scoped**. `ALTER TABLE ... DISABLE TRIGGER` would remove them from the
whole database, so a concurrently running suite would watch its own append-only
assertions pass when they should fail. That is not hypothetical — it produced one
spurious failure before the change. `pnpm test:db` and `pnpm test:phase3` now pass when
run in parallel.

### Two decisions worth knowing

**Ledger posting runs at `SERIALIZABLE`.** The balance check aggregates rows the
transaction has not locked, so under `READ COMMITTED` two operators drawing from the
same cylinder would both see a sufficient balance and both commit. The test
`concurrent transfers cannot overdraw a cylinder` asserts exactly one of two racing
7 kg withdrawals against a 10 kg cylinder succeeds.

**Masses never touch a JavaScript float.** `src/lib/decimal.ts` works in integer
bigint at scale 3 and only renders to a decimal string at the database boundary.
Postgres returns `numeric` as a string precisely so this stays lossless.

## What is live vs still seeded

**Live against Postgres:** sign-in/sign-up, route protection, the dashboard shell
(project selector, sidebar, global search, notifications), the recovery register,
detail page and review workflow, and — as of Phase 3 — the container register,
container detail (ledger, composition, lineage graph, evidence, audit), the movement
register, movement detail, and the transfer builder, which now posts through
`postTransfer`. Phase 4 adds the sample register, sample registration, the chain of
custody, laboratory result entry and quality review. Phase 5 adds the shipment
register, consignment and weigh-in, the destruction register, certificate entry,
approval and lock. Phase 6 adds the mass-balance statement, the exception queue and
its resolution workflow, and reporting-period readiness, lock and unlock. Phase 7 adds
the chain-of-custody walk, the register exports and the verification package.

**`src/lib/data.ts` no longer exists.** Every screen reads the database. The seeded
module, its self-check and the orphaned `domain.ts` were deleted once the last seven
screens were wired in Phase 9.

The recovery register renders an empty state until a recovery exists, because the
Phase 1 seed deliberately creates none. Run `pnpm demo:recovery` for a populated view.

## Deployment (Railway)

The app runs as one service alongside Railway's managed PostgreSQL.

| | |
|---|---|
| Project | `cryolith` |
| App service | `cryolith-app`, deployed from `fabwaseem/refrigerant` on `main` |
| Database | `Postgres-S3M4` — managed PostgreSQL 18, persistent volume at `/var/lib/postgresql/data` |
| Evidence volume | mounted at `/data`; `STORAGE_LOCAL_ROOT=/data/storage` |
| URL | https://cryolith-app-production.up.railway.app |

`railway.json` holds the build and deploy configuration. The important line is the
pre-deploy step:

```json
"preDeployCommand": ["pnpm db:migrate"]
```

That applies the Drizzle migrations **and** the hand-written guard SQL — triggers,
the EXCLUDE constraint, and the derivation functions — before the new version serves
traffic. A deploy that reached users before its guards were attached would leave a
window in which the ledger was mutable.

### Why the two volumes matter

Neither is optional. The database volume is obvious. The `/data` one is less so: evidence
files live on the filesystem behind the S3-shaped storage interface, and a container
filesystem is discarded on every redeploy. Without it the first redeploy would silently
empty the evidence store, and the verification package would start reporting `missing`
for files whose checksums are still on record — which is exactly the failure the package
is designed to detect, caused by the deployment rather than by anyone tampering.

### Build note

Nixpacks pins `corepack@0.24.1`, which cannot launch pnpm 11 under Node 24 — the install
step dies with `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING`. The service therefore sets:

```
NIXPACKS_INSTALL_CMD = npm install -g pnpm@11.13.0 && pnpm install --frozen-lockfile
```

which installs pnpm directly and skips the corepack shim. Downgrading `packageManager`
to pnpm 9 would also work, but pinning the version the repo is actually developed against
is worth one environment variable.

### The first administrator

A fresh deployment has a schema and no way in. On the app service:

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='<generated>' pnpm db:create-admin
```

The password is read from the environment and never generated, defaulted, printed or
logged — a generated password has to be shown somewhere to be usable, and on a hosted
deployment "somewhere" means the build log, which is retained. Generate one with
`openssl rand -base64 24`. The script is idempotent: run again and it grants admin on any
new project without touching the existing password.

## Before a pilot

Run `pnpm preflight`. It checks the things that are correct in the code and wrong in the
environment, and exits non-zero so it can gate a deployment. Against this development
database it currently reports:

| Check | State |
|---|---|
| Database role | **fail** — connected as `postgres`, a superuser. It can `ALTER TABLE … DISABLE TRIGGER`, which turns the append-only audit trail from enforced into advisory. |
| Database password | **fail** — 4 characters. |
| `BETTER_AUTH_SECRET` | **fail** — 9 characters. Session tokens are signed with it. |
| `STORAGE_SIGNING_SECRET` | **fail** — 9 characters. Evidence URLs are signed with it. |
| Evidence storage | **fail** — 2 rows from an early `demo:recovery` run point at objects that were never written. |

Everything else passes: the append-only guards are attached and enabled, the derivation
functions are present, the period-overlap constraint holds, the verifier role holds no
write permission, and conservation is exact.

The first four are environment changes: run `scripts/setup-db.sql` to create the
non-superuser `cryolith` role, then rotate the three secrets. The fifth clears with
`pnpm db:reset && pnpm db:seed && pnpm db:pilot` — `demo-recovery.ts` used to fabricate a
storage key without uploading anything, which is now fixed, but the rows it wrote remain.

## Not yet built

1. **A visual pass** — every screen is wired and typed and the build is clean, but none
   has been confirmed in a browser, because that needs a signed-in session.
2. **Evidence upload from the browser.** The storage driver, checksums, signed URLs and
   the download route all work, and the seed and pilot scripts upload real objects — but
   no screen has a file input. The recovery wizard therefore creates a **draft**: its
   photograph checkboxes cannot produce evidence rows, and marking it submitted would
   claim evidence the record does not have.
2. **QR generation and scanning**; offline capture queue.
3. **S3 driver** — the storage interface is S3-shaped and the local driver implements it
   fully, including signed URLs. `STORAGE_DRIVER=s3` needs one new driver file.
4. **Two requirements are partial**, both marked ◐ in the matrix with the reasoning
   written down: REQ-52 (no project↔laboratory approval list to validate against) and
   REQ-61 (no methodology DRE threshold to compare against).
