# Cryolith

**Live demo:** https://cryolith.vercel.app (seeded sandbox data)

Measurement, reporting and verification (MRV) platform for refrigerant recovery and destruction, with a full chain of custody from recovery event to destruction certificate.

Built against the Isometric HFC and ODS Recovery and Destruction Protocol workflow. The specification set (requirements matrix, data model, lineage and mass-balance rules, screen map, UI spec) lives in [`docs/`](docs).

## What it does

- **Recovery register**: record recoveries in the field, review and accept them
- **Containers and movements**: cylinders and tanks, transfers, consolidation and splits, all posted to a ledger
- **Lineage**: every kilogram traces back to its source recoveries through a lineage graph, with composition apportioned by mass fraction
- **Sampling and laboratory analysis**: chain of custody for samples, result entry and quality review
- **Shipment and destruction**: consignments, weigh-in, destruction certificates, approval and lock
- **Mass balance and exceptions**: per-period mass balance statement, an exception queue with severity driven by configurable tolerance, reporting-period readiness, lock and unlock
- **Reports and verification package**: chain-of-custody walk, register exports and an evidence package with checksums
- **Administration**: organisations, projects, locations, users and roles, with a read-only verifier role
- Marketing site, authentication and route protection

## The central design commitment

**A container balance is never stored. It is derived from the movement ledger.**

Inventory is a series of immutable events. Every quantity in the UI (container balances, mass balance, composition, lineage) is computed from those events at read time, using SQL `numeric` functions in the database.

- The ledger primitive cannot express an unbalanced event: a movement line debits its source `quantity + loss` and credits its destination `quantity`.
- Reconciliation happens in `src/server/movements.ts`, where the operator-declared quantity meets the destination scale reading. The gap is apportioned back across the sources by mass fraction, and its severity depends on a tolerance configured per project (informational, warning, material, blocking).
- Posting runs at `SERIALIZABLE`, so two operators cannot both overdraw the same cylinder. A test asserts exactly one of two racing withdrawals succeeds.
- Masses never touch a JavaScript float: `src/lib/decimal.ts` works in integer bigint at scale 3 and converts to a decimal string only at the database boundary.

### What the database enforces on its own

Beyond 19 CHECK constraints, hand-written guards in `drizzle/guards/` make the audit trail enforced rather than advisory:

- `audit_event` rejects UPDATE and DELETE
- posted `material_event` rows reject deletion and substantive edits; voiding needs a reason
- movement lines of a posted event are immutable and locked destruction events reject edits
- reporting periods cannot overlap within a project (GiST EXCLUDE)
- `container_balance()`, `project_unaccounted_mass()` and `container_lineage_upstream()` compute in SQL

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, shadcn/ui on Base UI, TanStack Table v8, React Flow with dagre for the lineage graph, react-hook-form and zod, Drizzle ORM, PostgreSQL 18, Better Auth.

## Quick start

Requires Node 22+, pnpm and a PostgreSQL database.

```bash
pnpm install
cp .env.example .env.local     # fill in DATABASE_URL and the two secrets below
pnpm db:migrate                # schema and the integrity guards
pnpm db:seed                   # reference data; prints the seeded accounts' password
pnpm dev                       # http://localhost:3333
```

For a local non-superuser database role, edit the password in `scripts/setup-db.sql` and run `psql -U postgres -f scripts/setup-db.sql`. The application role is deliberately not a superuser, because a superuser can disable the append-only triggers.

Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

On a fresh database there is no administrator. Create the first one with:

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='<a strong password>' pnpm db:create-admin
```

### Scripts

| Script | Purpose |
| --- | --- |
| `pnpm verify` | typecheck and lint |
| `pnpm test:all` | the nine phase suites against a real database |
| `pnpm preflight` | pre-pilot security and integrity checks (role, secrets, guards, storage) |
| `pnpm db:pilot` | build a pilot dataset through the services |
| `pnpm demo:recovery` | drive one recovery through the real workflow |
| `pnpm db:reset` | wipe and recreate |

## Environment variables

Names only; see [`.env.example`](.env.example) for comments.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | session signing secret and public app URL |
| `STORAGE_DRIVER`, `STORAGE_LOCAL_ROOT` | evidence storage driver and path |
| `STORAGE_SIGNING_SECRET` | signs evidence download URLs |
| `S3_*` | reserved for a future S3 driver |

## Deployment

`railway.json` contains a Nixpacks build with a pre-deploy step that runs `pnpm db:migrate`, so the guard SQL is attached before a new version serves traffic. Any host that runs Next.js plus Postgres works. Evidence files are written through an S3-shaped storage interface; the local driver needs a persistent volume, because a container filesystem is discarded on redeploy.

## Status

Phases 0 to 9 of the plan are implemented and covered by 230 database-backed tests. Not built yet:

1. Evidence upload from the browser (storage, checksums, signed URLs and download already work; no screen has a file input, so the recovery wizard creates drafts)
2. QR generation and scanning, and an offline capture queue
3. An S3 storage driver (the interface is ready; it needs one driver file)
4. Two partially covered requirements, REQ-52 and REQ-61, marked in the requirements matrix with the reasoning

## License

[MIT](LICENSE)

Built by [Waseem Anjum](https://fabwaseem.com).
