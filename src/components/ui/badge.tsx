import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  [
    "group/badge inline-flex w-fit shrink-0 items-center justify-center gap-1.5",
    "rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
    "ring-1 ring-inset transition-colors duration-200",
    "[&>svg]:pointer-events-none [&>svg]:size-3",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground ring-transparent",
        secondary: "bg-surface-2 text-secondary-foreground ring-[var(--hairline)]",
        outline: "bg-transparent text-foreground ring-[var(--hairline-strong)]",
        brand: "bg-brand-muted text-brand-foreground ring-brand/25 dark:text-brand",
        success:
          "bg-success-muted text-success-foreground ring-success/25 dark:text-success",
        warning:
          "bg-warning-muted text-warning-foreground ring-warning/30 dark:text-warning",
        destructive:
          "bg-critical-muted text-critical-foreground ring-critical/30 dark:text-critical",
        ghost: "bg-transparent text-muted-foreground ring-transparent",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      { className: cn(badgeVariants({ variant }), className) },
      props
    ),
    render,
    state: { slot: "badge", variant },
  })
}

export { Badge, badgeVariants }
