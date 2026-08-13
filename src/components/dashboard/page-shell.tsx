import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A Button that navigates. Base UI's Button asserts a native <button> unless
 * told otherwise, so `nativeButton={false}` is required when the rendered
 * element is an anchor — wrapped here so no call site has to remember it.
 */
export function LinkButton({
  href,
  children,
  className,
  variant,
  size = "default",
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
}) {
  return (
    <Button
      variant={variant}
      size={size}
      nativeButton={false}
      render={<Link href={href} />}
      className={className}
    >
      {children}
    </Button>
  );
}

/** Consistent page frame. Every dashboard route uses this — no bespoke padding. */
export function Page({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[1600px] px-4 py-7 sm:px-7 sm:py-9",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  eyebrow,
  meta,
  status,
  actions,
  backHref,
  backLabel,
}: {
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  meta?: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className="mb-7">
      {backHref ? (
        <Link
          href={backHref}
          className="group mb-5 inline-flex items-center gap-1 text-[12px] text-muted-foreground transition-colors duration-200 hover:text-foreground"
        >
          <ChevronLeft
            className="size-3.5 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:-translate-x-0.5"
            strokeWidth={1.5}
          />
          {backLabel ?? "Back"}
        </Link>
      ) : null}

      {eyebrow ? <p className="eyebrow mb-2.5">{eyebrow}</p> : null}

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[27px] leading-[1.08] font-semibold sm:text-[32px]">
              {title}
            </h1>
            {status}
          </div>
          {meta ? (
            <div className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              {meta}
            </div>
          ) : null}
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>

      {/* Hairline rule that fades out — closes the header without boxing it in */}
      <div className="mt-6 h-px bg-gradient-to-r from-[var(--hairline-strong)] via-[var(--hairline)] to-transparent" />
    </header>
  );
}

/**
 * A titled panel: hairline edge, lit top bevel, layered ambient shadow.
 * The default container for grouped operational content.
 */
export function Panel({
  title,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border border-[var(--hairline)] bg-surface-1",
        "shadow-[var(--elevation-1),var(--bevel)]",
        className,
      )}
    >
      {title ? (
        <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] bg-surface-2/60 px-4 py-2.5">
          <h2 className="font-mono text-[10px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Label/value pair used throughout the detail pages. */
export function Field({
  label,
  children,
  className,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1.5 text-[13px] break-words",
          mono && "font-mono tabular-nums",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

export function FieldGrid({
  children,
  columns = 2,
  className,
}: {
  children: React.ReactNode;
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-5",
        columns === 2 && "grid-cols-2",
        columns === 3 && "grid-cols-2 md:grid-cols-3",
        columns === 4 && "grid-cols-2 md:grid-cols-4",
        className,
      )}
    >
      {children}
    </dl>
  );
}

export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid-field flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--hairline-strong)] px-6 py-16 text-center text-foreground/10">
      <p className="font-display text-[15px] font-semibold text-foreground">
        {title}
      </p>
      {detail ? (
        <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-muted-foreground">
          {detail}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/**
 * Metric tile. Quantities are the product's headline content, so they get the
 * mono face at display scale with the unit set back.
 */
export function Metric({
  label,
  value,
  unit = "kg",
  detail,
  tone = "default",
  href,
  className,
}: {
  label: string;
  value: string;
  unit?: string | null;
  detail?: React.ReactNode;
  tone?: "default" | "success" | "critical" | "brand";
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-2.5 font-mono text-[25px] leading-none font-medium tracking-[-0.02em] tabular-nums",
          tone === "success" && "text-success",
          tone === "critical" && "text-critical",
          tone === "brand" && "text-brand",
        )}
      >
        {value}
        {unit ? (
          <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">
            {unit}
          </span>
        ) : null}
      </p>
      {detail ? (
        <p className="mt-2 text-[11px] text-muted-foreground">{detail}</p>
      ) : null}
    </>
  );

  return (
    <div className={cn("bg-surface-1", className)}>
      {href ? (
        <Link
          href={href}
          className="block px-4 py-4 transition-colors duration-200 hover:bg-surface-2"
        >
          {body}
        </Link>
      ) : (
        <div className="px-4 py-4">{body}</div>
      )}
    </div>
  );
}

/** Row of metric tiles sharing hairline dividers — one continuous instrument. */
export function MetricRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-px overflow-hidden rounded-xl border border-[var(--hairline)] bg-[var(--hairline)]",
        "shadow-[var(--elevation-1),var(--bevel)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
