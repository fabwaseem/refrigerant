import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-20 w-full rounded-md border border-[var(--hairline-strong)] bg-surface-2 px-3 py-2.5 text-[13px] leading-relaxed",
        "shadow-[var(--inset-well)]",
        "transition-[border-color,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
        "outline-none placeholder:text-muted-foreground/70",
        "hover:border-[color-mix(in_oklch,var(--hairline-strong),var(--foreground)_10%)]",
        "focus-visible:border-brand/50 focus-visible:bg-surface-1",
        "focus-visible:shadow-[var(--focus-brand),var(--inset-well-soft)]",
        "disabled:pointer-events-none disabled:opacity-50",
        "aria-invalid:border-critical/55 aria-invalid:shadow-[var(--focus-critical)]",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
