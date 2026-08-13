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
  size = "sm",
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
      className={cn("h-9 gap-1.5 text-[13px]", className)}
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
    <div className={cn("mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8", className)}>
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
    <header className="mb-6">
      {backHref ? (
        <Link
          href={backHref}
          className="mb-4 inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-3.5" strokeWidth={1.5} />
          {backLabel ?? "Back"}
        </Link>
      ) : null}

      {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] leading-tight font-medium tracking-[-0.025em] sm:text-[30px]">
              {title}
            </h1>
            {status}
          </div>
          {meta ? (
            <div className="mt-1.5 text-[13px] text-muted-foreground">{meta}</div>
          ) : null}
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </header>
  );
}

/** A titled panel. The default container for grouped operational content. */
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
    <section className={cn("min-w-0 rounded-xl border bg-card", className)}>
      {title ? (
        <div className="flex items-center justify-between gap-4 border-b px-4 py-3">
          <h2 className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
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
      <dt className="text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1 text-[13px] break-words",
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
    <div className="grid-field flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center text-foreground/10">
      <p className="text-[14px] font-medium text-foreground">{title}</p>
      {detail ? (
        <p className="mt-1.5 max-w-sm text-[13px] text-muted-foreground">{detail}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
