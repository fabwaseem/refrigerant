import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Buttons read as machined hardware: a hairline edge, a lit top bevel, a
 * layered ambient shadow, and a real 1px press. No flat rectangles.
 */
const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 items-center justify-center gap-2",
    "rounded-[--radius-md] border font-medium whitespace-nowrap select-none",
    "transition-[transform,background-color,border-color,box-shadow,color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
    "outline-none active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-45",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default: [
          "border-transparent bg-primary text-primary-foreground",
          "shadow-[var(--elevation-1),var(--bevel-strong)]",
          "hover:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_14%)]",
          "hover:shadow-[var(--elevation-2),var(--bevel-strong)]",
          "active:shadow-[var(--elevation-1),var(--bevel-strong)]",
        ].join(" "),
        brand: [
          "border-transparent bg-brand text-white",
          "shadow-[var(--elevation-1),var(--bevel-strong)]",
          "hover:bg-[color-mix(in_oklch,var(--brand),black_10%)]",
          "hover:shadow-[var(--elevation-2),var(--bevel-strong)]",
        ].join(" "),
        outline: [
          "border-[var(--hairline-strong)] bg-surface-1 text-foreground",
          "shadow-[var(--elevation-1),var(--bevel)]",
          "hover:bg-surface-2 hover:border-[var(--hairline-strong)]",
          "aria-expanded:bg-surface-2",
        ].join(" "),
        secondary: [
          "border-[var(--hairline)] bg-secondary text-secondary-foreground",
          "hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
        ].join(" "),
        ghost: [
          "border-transparent text-muted-foreground",
          "hover:bg-accent hover:text-foreground",
          "aria-expanded:bg-accent aria-expanded:text-foreground",
        ].join(" "),
        destructive: [
          "border-critical/25 bg-critical-muted text-critical-foreground dark:text-critical",
          "hover:bg-[color-mix(in_oklch,var(--critical-muted),var(--critical)_12%)]",
        ].join(" "),
        link: "border-transparent text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-3.5 text-[13px] [&_svg:not([class*='size-'])]:size-4",
        xs: "h-7 gap-1.5 rounded-[--radius-sm] px-2 text-[11px] [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-2.5 text-[12px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 px-5 text-[14px] [&_svg:not([class*='size-'])]:size-4",
        pill: "h-11 rounded-full px-6 text-[14px] [&_svg:not([class*='size-'])]:size-4",
        icon: "size-9 [&_svg:not([class*='size-'])]:size-4",
        "icon-xs": "size-7 rounded-[--radius-sm] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-11 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
