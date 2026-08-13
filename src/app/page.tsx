import Link from "next/link";
import {
  GitBranch,
  Scale,
  Paperclip,
  TriangleAlert,
  History,
  ShieldCheck,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import { SiteNav } from "@/components/landing/site-nav";
import { CustodyChain } from "@/components/landing/custody-chain";
import { Mark } from "@/components/landing/mark";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */

const LEDGER_LINES = [
  { op: "+", qty: "5.2", ref: "Recovery R-0281", meta: "Ahmed K. · Dubai" },
  { op: "+", qty: "4.1", ref: "Recovery R-0284", meta: "Ahmed K. · Dubai" },
  { op: "−", qty: "8.8", ref: "Transfer T-0100 → T-0004", meta: "Facility A" },
  { op: "−", qty: "0.2", ref: "Recorded handling loss", meta: "Approved" },
] as const;

type Capability = {
  icon: LucideIcon;
  title: string;
  body: string;
  span: string;
  feature?: boolean;
};

const CAPABILITIES: readonly Capability[] = [
  {
    icon: GitBranch,
    title: "Container lineage",
    body: "Consolidate ten cylinders into a tank and the tank remembers all ten. Trace forward from any recovery, or backward from any destruction batch, without reconstructing anything by hand.",
    span: "lg:col-span-7 lg:row-span-2",
    feature: true,
  },
  {
    icon: Scale,
    title: "Mass balance",
    body: "Opening + inflows − outflows − destruction − losses = closing. Computed continuously at container, partner, batch and project level.",
    span: "lg:col-span-5",
  },
  {
    icon: Paperclip,
    title: "Evidence by design",
    body: "Photos, attestations, weight tickets, lab reports and certificates attach to the event as it happens — never bolted on afterwards.",
    span: "lg:col-span-5",
  },
  {
    icon: TriangleAlert,
    title: "Exceptions",
    body: "Discrepancies past tolerance surface immediately and block the reporting period until resolved.",
    span: "lg:col-span-4",
  },
  {
    icon: History,
    title: "Audit trail",
    body: "Append-only. Every correction retains the previous value, the author, the timestamp and the reason.",
    span: "lg:col-span-4",
  },
  {
    icon: ShieldCheck,
    title: "Verification readiness",
    body: "A live checklist against protocol requirements, so you know before the verifier does.",
    span: "lg:col-span-4",
  },
] as const;

const ROLES = [
  { name: "Field technician", detail: "Recover, scan, photograph, attest" },
  { name: "Facility operator", detail: "Receive, weigh, transfer, consolidate" },
  { name: "Laboratory", detail: "Register samples, submit composition" },
  { name: "Project manager", detail: "Review, resolve, lock periods" },
  { name: "Administrator", detail: "Master data, configuration, corrections" },
  { name: "Auditor / verifier", detail: "Read-only lineage and evidence" },
] as const;

/* -------------------------------------------------------------------------- */

export default function LandingPage() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#050505] text-white">
      <div className="grain" aria-hidden />
      <SiteNav />

      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden px-4 pt-32 pb-24 sm:px-6 sm:pt-40 lg:pt-48 lg:pb-32">
        {/* Ambient mesh — cold-chain teal, kept far from the text */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-32 size-[46rem] rounded-full bg-[radial-gradient(circle,rgba(45,212,191,0.13),transparent_62%)] blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-56 -left-40 size-[38rem] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.09),transparent_65%)] blur-3xl"
        />
        <div
          aria-hidden
          className="grid-field pointer-events-none absolute inset-0 text-white [mask-image:radial-gradient(ellipse_75%_55%_at_50%_0%,black,transparent)]"
        />

        <div className="relative mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-12 lg:gap-16">
          {/* Editorial split — type left, instrument right */}
          <div className="lg:col-span-6 xl:col-span-6">
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[10px] font-medium tracking-[0.18em] text-white/55 uppercase backdrop-blur-sm">
                <span className="size-1 rounded-full bg-emerald-300" />
                Isometric HFC &amp; ODS v1.0
              </span>
            </Reveal>

            <Reveal delay={90}>
              <h1 className="mt-7 text-[clamp(2.75rem,7vw,4.75rem)] leading-[0.95] font-medium tracking-[-0.035em] text-balance">
                Every kilogram,
                <br />
                <span className="text-white/35">provable.</span>
              </h1>
            </Reveal>

            <Reveal delay={160}>
              <p className="mt-7 max-w-lg text-[15px] leading-relaxed text-white/50 sm:text-base">
                Cryolith is the material ledger for refrigerant recovery and
                destruction. Chain of custody, mass balance and verification
                evidence in a single system of record — from the equipment
                nameplate to the destruction certificate.
              </p>
            </Reveal>

            <Reveal delay={230}>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/dashboard"
                  className="group flex items-center justify-between gap-3 rounded-full bg-white py-1.5 pr-1.5 pl-6 text-[14px] font-medium text-black transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] sm:justify-start"
                >
                  <span>Explore the platform</span>
                  <span className="flex size-9 items-center justify-center rounded-full bg-black/8 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105 group-hover:bg-black/12">
                    <ArrowUpRight className="size-4" strokeWidth={1.5} />
                  </span>
                </Link>

                <a
                  href="#chain"
                  className="rounded-full border border-white/12 px-6 py-3.5 text-center text-[14px] text-white/70 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-white/25 hover:text-white active:scale-[0.98]"
                >
                  How custody works
                </a>
              </div>
            </Reveal>

            <Reveal delay={300}>
              <dl className="mt-14 grid grid-cols-3 gap-6 border-t border-white/8 pt-8">
                {[
                  ["302", "Recovery events"],
                  ["100%", "Lineage traceable"],
                  ["6", "Custody stages"],
                ].map(([value, label]) => (
                  <div key={label}>
                    <dt className="font-mono text-2xl tracking-tight tabular-nums text-white">
                      {value}
                    </dt>
                    <dd className="mt-1 text-[11px] leading-snug text-white/35">
                      {label}
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>

          <Reveal delay={180} className="lg:col-span-6 xl:col-span-6">
            <CustodyChain />
          </Reveal>
        </div>
      </section>

      {/* ================= CHAIN NARRATIVE ================= */}
      <section
        id="chain"
        className="relative border-t border-white/6 px-4 py-24 sm:px-6 lg:py-32"
      >
        <div className="mx-auto max-w-7xl">
          <Reveal className="max-w-2xl">
            <p className="eyebrow text-white/40">Chain of custody</p>
            <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.03] font-medium tracking-[-0.03em] text-balance">
              The material moves. The record follows it.
            </h2>
            <p className="mt-6 text-[15px] leading-relaxed text-white/45">
              Refrigerant is combined, split, sampled and shipped. Most systems
              flatten that history the moment two cylinders are consolidated.
              Cryolith keeps the parent–child lineage permanently, at every stage.
            </p>
          </Reveal>

          <div className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Recovery",
                body: "Technician records the event on a phone. GPS, timestamp and identity are captured automatically, not typed.",
              },
              {
                step: "02",
                title: "Receipt",
                body: "The facility weighs the cylinder. Measured contents are compared against declared — never silently overwritten.",
              },
              {
                step: "03",
                title: "Consolidation",
                body: "Cylinders feed a tank. Each contributing source and its quantity is retained as a lineage edge.",
              },
              {
                step: "04",
                title: "Destruction",
                body: "The batch is sampled, shipped and destroyed. The certificate closes a chain that traces back to every source.",
              },
            ].map((item, i) => (
              <Reveal key={item.step} delay={i * 80}>
                <div className="h-full rounded-[1.75rem] border border-white/8 bg-white/[0.02] p-1.5">
                  <div className="flex h-full flex-col rounded-[calc(1.75rem-0.375rem)] bg-white/[0.02] p-6 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
                    <span className="font-mono text-[10px] tracking-[0.18em] text-emerald-300/70">
                      {item.step}
                    </span>
                    <h3 className="mt-4 text-[15px] font-medium tracking-tight text-white/90">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-white/40">
                      {item.body}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ================= LEDGER PROOF ================= */}
      <section
        id="ledger"
        className="relative border-t border-white/6 px-4 py-24 sm:px-6 lg:py-32"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <p className="eyebrow text-white/40">The ledger</p>
            <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.03] font-medium tracking-[-0.03em] text-balance">
              A balance is never stored. It is derived.
            </h2>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-white/45">
              Container quantities are not fields that get overwritten. Every
              physical movement is an immutable event, and the balance is the sum
              of those events. That is the difference between a database a
              verifier can audit and one they have to take on trust.
            </p>

            <ul className="mt-9 space-y-3.5">
              {[
                "Posted movements cannot be deleted — only reversed by a new controlled transaction",
                "Corrections retain the original value, the author and the reason",
                "Ledger writes are atomic: the event, its movements and its audit record commit together",
              ].map((line) => (
                <li key={line} className="flex gap-3 text-[13px] text-white/45">
                  <span
                    aria-hidden
                    className="mt-[7px] size-1 shrink-0 rounded-full bg-emerald-300/70"
                  />
                  <span className="leading-relaxed">{line}</span>
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={140}>
            <div className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-1.5">
              <div className="rounded-[calc(2rem-0.375rem)] bg-black/50 p-6 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] sm:p-7">
                <div className="flex items-baseline justify-between border-b border-white/8 pb-4">
                  <span className="font-mono text-[13px] tracking-tight text-white">
                    C-0081
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.12em] text-white/35 uppercase">
                    Container ledger
                  </span>
                </div>

                <div className="mt-4 space-y-0.5">
                  {LEDGER_LINES.map((line, i) => (
                    <div
                      key={line.ref}
                      className={cn(
                        "flex items-center gap-4 rounded-lg px-2 py-2.5 transition-colors duration-500",
                        i % 2 === 0 ? "bg-white/[0.02]" : "",
                      )}
                    >
                      <span
                        className={cn(
                          "w-3 shrink-0 text-center font-mono text-[13px]",
                          line.op === "+" ? "text-emerald-300/80" : "text-white/35",
                        )}
                      >
                        {line.op}
                      </span>
                      <span className="w-14 shrink-0 text-right font-mono text-[13px] tabular-nums text-white/90">
                        {line.qty}
                        <span className="ml-1 text-[10px] text-white/30">kg</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] text-white/65">
                          {line.ref}
                        </span>
                        <span className="block truncate text-[10px] text-white/25">
                          {line.meta}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-4">
                  <span className="font-mono text-[10px] tracking-[0.12em] text-white/40 uppercase">
                    Calculated balance
                  </span>
                  <span className="font-mono text-[17px] tracking-tight tabular-nums text-emerald-300">
                    0.3
                    <span className="ml-1 text-[11px] text-emerald-300/50">kg</span>
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ================= CAPABILITIES BENTO ================= */}
      <section
        id="capabilities"
        className="relative border-t border-white/6 px-4 py-24 sm:px-6 lg:py-32"
      >
        <div className="mx-auto max-w-7xl">
          <Reveal className="max-w-2xl">
            <p className="eyebrow text-white/40">Capabilities</p>
            <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.03] font-medium tracking-[-0.03em] text-balance">
              Built for the verifier in the room.
            </h2>
          </Reveal>

          <div className="mt-14 grid auto-rows-[minmax(0,auto)] gap-3 lg:grid-cols-12">
            {CAPABILITIES.map((cap, i) => (
              <Reveal
                key={cap.title}
                delay={i * 70}
                className={cn("lg:col-span-4", cap.span)}
              >
                <div className="h-full rounded-[1.75rem] border border-white/8 bg-white/[0.02] p-1.5">
                  <div
                    className={cn(
                      "flex h-full flex-col rounded-[calc(1.75rem-0.375rem)] bg-white/[0.02] p-7 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]",
                      cap.feature && "lg:p-9",
                    )}
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03]">
                      <cap.icon
                        className="size-4 text-emerald-300/80"
                        strokeWidth={1.25}
                      />
                    </span>

                    <h3
                      className={cn(
                        "mt-6 font-medium tracking-tight text-white/90",
                        cap.feature ? "text-2xl lg:text-3xl" : "text-[15px]",
                      )}
                    >
                      {cap.title}
                    </h3>
                    <p
                      className={cn(
                        "mt-3 leading-relaxed text-white/40",
                        cap.feature ? "max-w-md text-[15px]" : "text-[13px]",
                      )}
                    >
                      {cap.body}
                    </p>

                    {cap.feature ? (
                      <div className="mt-auto pt-10">
                        <LineageSketch />
                      </div>
                    ) : null}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ================= ROLES ================= */}
      <section
        id="roles"
        className="relative border-t border-white/6 px-4 py-24 sm:px-6 lg:py-32"
      >
        <div className="mx-auto max-w-7xl">
          <Reveal className="max-w-2xl">
            <p className="eyebrow text-white/40">Roles</p>
            <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.03] font-medium tracking-[-0.03em] text-balance">
              Three products in one platform.
            </h2>
            <p className="mt-6 text-[15px] leading-relaxed text-white/45">
              A field technician on a phone, an operator reconciling weights on a
              tablet, and an auditor tracing a destroyed batch backwards need
              genuinely different interfaces — not one interface at three widths.
            </p>
          </Reveal>

          <div className="mt-14 grid gap-px overflow-hidden rounded-[1.5rem] border border-white/8 bg-white/8 sm:grid-cols-2 lg:grid-cols-3">
            {ROLES.map((role, i) => (
              <Reveal key={role.name} delay={i * 60}>
                <div className="h-full bg-[#070707] p-7 transition-colors duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-white/[0.03]">
                  <span className="font-mono text-[10px] tracking-[0.18em] text-white/25">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-4 text-[15px] font-medium tracking-tight text-white/90">
                    {role.name}
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-white/35">
                    {role.detail}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="relative border-t border-white/6 px-4 py-24 sm:px-6 lg:py-36">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 mx-auto size-[36rem] rounded-full bg-[radial-gradient(circle,rgba(45,212,191,0.1),transparent_65%)] blur-3xl"
        />
        <Reveal className="relative mx-auto max-w-3xl text-center">
          <h2 className="text-[clamp(2.25rem,5.5vw,4rem)] leading-[1] font-medium tracking-[-0.035em] text-balance">
            Bring a project to verification.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-[15px] leading-relaxed text-white/45">
            Walk the full chain — recovery through destruction — with a seeded
            pilot dataset, deliberate discrepancies included.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/dashboard"
              className="group flex w-full items-center justify-between gap-3 rounded-full bg-white py-1.5 pr-1.5 pl-6 text-[14px] font-medium text-black transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] sm:w-auto"
            >
              <span>Open the dashboard</span>
              <span className="flex size-9 items-center justify-center rounded-full bg-black/8 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105 group-hover:bg-black/12">
                <ArrowUpRight className="size-4" strokeWidth={1.5} />
              </span>
            </Link>
            <Link
              href="/sign-up"
              className="w-full rounded-full border border-white/12 px-6 py-3.5 text-center text-[14px] text-white/70 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-white/25 hover:text-white active:scale-[0.98] sm:w-auto"
            >
              Request access
            </Link>
          </div>
        </Reveal>
      </section>

      {/* ================= FOOTER ================= */}
      <footer className="border-t border-white/6 px-4 py-12 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <Mark className="size-5 text-white/70" />
            <span className="text-[13px] tracking-tight text-white/60">
              Cryolith
            </span>
          </div>
          <p className="text-center text-[11px] text-white/25">
            MRV &amp; chain of custody for refrigerant recovery and destruction
          </p>
          <div className="flex items-center gap-5 text-[11px] text-white/30">
            <Link href="/sign-in" className="transition-colors hover:text-white/60">
              Sign in
            </Link>
            <Link href="/dashboard" className="transition-colors hover:text-white/60">
              Platform
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/** Miniature lineage DAG for the feature tile — two cylinders into a tank. */
function LineageSketch() {
  return (
    <svg
      viewBox="0 0 320 108"
      fill="none"
      aria-hidden
      className="w-full max-w-sm text-white"
    >
      {[
        { d: "M40 22 C 96 22, 96 54, 152 54", o: 0.3 },
        { d: "M40 86 C 96 86, 96 54, 152 54", o: 0.3 },
        { d: "M186 54 H 268", o: 0.45 },
      ].map((p) => (
        <path
          key={p.d}
          d={p.d}
          stroke="currentColor"
          strokeOpacity={p.o}
          strokeWidth={1}
          fill="none"
        />
      ))}

      {[
        { x: 14, y: 14, label: "C-0081" },
        { x: 14, y: 78, label: "C-0084" },
      ].map((n) => (
        <g key={n.label}>
          <rect
            x={n.x - 12}
            y={n.y - 6}
            width={56}
            height={20}
            rx={6}
            fill="#0a0a0a"
            stroke="currentColor"
            strokeOpacity={0.18}
          />
          <text
            x={n.x + 16}
            y={n.y + 8}
            textAnchor="middle"
            className="fill-white/55 font-mono text-[9px]"
          >
            {n.label}
          </text>
        </g>
      ))}

      <rect
        x={152}
        y={44}
        width={34}
        height={20}
        rx={6}
        fill="#0a0a0a"
        stroke="currentColor"
        strokeOpacity={0.28}
      />
      <text
        x={169}
        y={58}
        textAnchor="middle"
        className="fill-white/70 font-mono text-[9px]"
      >
        T-04
      </text>

      <rect
        x={268}
        y={44}
        width={38}
        height={20}
        rx={6}
        fill="rgba(110,231,183,0.1)"
        stroke="rgb(110,231,183)"
        strokeOpacity={0.4}
      />
      <text
        x={287}
        y={58}
        textAnchor="middle"
        className="fill-emerald-300 font-mono text-[9px]"
      >
        D-001
      </text>
    </svg>
  );
}
