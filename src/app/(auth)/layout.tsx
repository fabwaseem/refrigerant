import Link from "next/link";
import { Mark } from "@/components/landing/mark";

/**
 * Auth split-canvas. The dark half carries the brand forward from the landing
 * page; the light half is the first taste of the operational product, so the
 * transition into the dashboard doesn't feel like a different application.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-2">
      {/* ---------------- Brand panel ---------------- */}
      <aside className="relative hidden overflow-hidden bg-[#050505] p-12 text-white lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -right-24 size-[34rem] rounded-full bg-[radial-gradient(circle,rgba(45,212,191,0.12),transparent_62%)] blur-3xl"
        />
        <div
          aria-hidden
          className="grid-field pointer-events-none absolute inset-0 text-white [mask-image:radial-gradient(ellipse_70%_60%_at_40%_35%,black,transparent)]"
        />

        <Link href="/" className="relative flex w-max items-center gap-2.5">
          <Mark className="size-6 text-white" />
          <span className="text-[15px] font-medium tracking-tight">Cryolith</span>
        </Link>

        <div className="relative mt-auto max-w-md">
          <p className="text-[10px] font-medium tracking-[0.18em] text-white/35 uppercase">
            System of record
          </p>
          <p className="mt-6 text-[26px] leading-[1.25] font-medium tracking-[-0.025em] text-balance">
            A destroyed kilogram should trace back to the equipment nameplate it
            came from.
          </p>
          <p className="mt-6 text-[13px] leading-relaxed text-white/40">
            Recovery, custody, consolidation, sampling, shipment and destruction —
            held in one auditable ledger.
          </p>
        </div>

        <div className="relative mt-12 grid grid-cols-3 gap-6 border-t border-white/8 pt-8">
          {[
            ["Append-only", "Ledger"],
            ["Full", "Lineage"],
            ["Evidence", "By design"],
          ].map(([a, b]) => (
            <div key={a}>
              <p className="text-[13px] font-medium tracking-tight text-white/85">
                {a}
              </p>
              <p className="mt-0.5 text-[11px] text-white/30">{b}</p>
            </div>
          ))}
        </div>
      </aside>

      {/* ---------------- Form panel ---------------- */}
      <main className="relative flex flex-col justify-center bg-background px-5 py-12 sm:px-10 lg:px-16">
        <Link
          href="/"
          className="absolute top-8 left-5 flex items-center gap-2.5 sm:left-10 lg:hidden"
        >
          <Mark className="size-5 text-foreground" />
          <span className="text-[14px] font-medium tracking-tight">Cryolith</span>
        </Link>

        <div className="mx-auto w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
