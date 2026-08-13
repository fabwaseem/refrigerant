import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

/**
 * Inputs are recessed wells, not outlined boxes — an inner shadow reads as a
 * surface you can put something into, which is the whole affordance.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-[--radius-md] border border-[var(--hairline-strong)] bg-surface-2 px-3 text-[13px]",
        "shadow-[inset_0_1px_2px_oklch(0.2_0.02_262/0.05)]",
        "transition-[border-color,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
        "outline-none placeholder:text-muted-foreground/70",
        "hover:border-[color-mix(in_oklch,var(--hairline-strong),var(--foreground)_10%)]",
        "focus-visible:border-brand/50 focus-visible:bg-surface-1",
        "focus-visible:shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_18%,transparent),inset_0_1px_2px_oklch(0.2_0.02_262/0.03)]",
        "disabled:pointer-events-none disabled:opacity-50",
        "aria-invalid:border-critical/55 aria-invalid:shadow-[0_0_0_3px_color-mix(in_oklch,var(--critical)_15%,transparent)]",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-[13px] file:font-medium file:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Input }
