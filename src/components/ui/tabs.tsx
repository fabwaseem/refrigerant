"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn("group/tabs flex gap-3 data-horizontal:flex-col", className)}
      {...props}
    />
  )
}

/**
 * A recessed track holding a raised active tab — a physical segmented control
 * rather than a tinted rectangle.
 */
const tabsListVariants = cva(
  [
    "group/tabs-list inline-flex w-fit items-center justify-center gap-0.5",
    "rounded-[--radius-lg] p-1 text-muted-foreground",
    "group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col",
    "data-[variant=line]:rounded-none",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "border border-[var(--hairline)] bg-surface-2 shadow-[inset_0_1px_2px_oklch(0.2_0.02_262/0.04)]",
        line: "gap-4 border-0 bg-transparent p-0 shadow-none",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
        "rounded-[--radius-md] border border-transparent px-3 py-1.5",
        "text-[13px] font-medium text-muted-foreground",
        "transition-[color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
        "outline-none hover:text-foreground",
        "group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start",
        "disabled:pointer-events-none disabled:opacity-50",
        // Raised active pill (default variant)
        "group-data-[variant=default]/tabs-list:data-active:border-[var(--hairline)]",
        "group-data-[variant=default]/tabs-list:data-active:bg-surface-1",
        "group-data-[variant=default]/tabs-list:data-active:text-foreground",
        "group-data-[variant=default]/tabs-list:data-active:shadow-[var(--elevation-1),var(--bevel)]",
        // Underline treatment (line variant)
        "group-data-[variant=line]/tabs-list:px-0 group-data-[variant=line]/tabs-list:pb-2.5",
        "group-data-[variant=line]/tabs-list:data-active:text-foreground",
        "after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-brand after:opacity-0 after:transition-opacity after:duration-300",
        "group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
