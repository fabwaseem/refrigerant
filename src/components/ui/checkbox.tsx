"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"

import { cn } from "@/lib/utils"
import { CheckIcon } from "lucide-react"

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-[18px] shrink-0 items-center justify-center",
        "rounded-[5px] border border-[var(--hairline-strong)] bg-surface-2",
        "shadow-[inset_0_1px_2px_oklch(0.2_0.02_262/0.06)]",
        "transition-[background-color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
        "outline-none",
        // Expand the hit target well past the 18px box for touch
        "after:absolute after:-inset-x-3 after:-inset-y-2.5",
        "hover:border-[color-mix(in_oklch,var(--hairline-strong),var(--foreground)_16%)]",
        "data-checked:border-transparent data-checked:bg-brand data-checked:text-white",
        "data-checked:shadow-[var(--elevation-1),var(--bevel-strong)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "group-has-disabled/field:opacity-50",
        "aria-invalid:border-critical/55",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current [&>svg]:size-3"
      >
        <CheckIcon strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
