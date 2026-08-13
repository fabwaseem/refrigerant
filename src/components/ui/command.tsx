"use client"

import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"

import { cn } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { SearchIcon } from "lucide-react"

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "flex size-full flex-col overflow-hidden bg-popover text-popover-foreground",
        className
      )}
      {...props}
    />
  )
}

/**
 * Full-bleed command palette.
 *
 * The search field is the dialog's header rather than a boxed input floating
 * inside it — a control-in-a-panel reads as a form, and this is a launcher.
 */
function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  showCloseButton = false,
  footer,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  title?: string
  description?: string
  className?: string
  showCloseButton?: boolean
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          "top-[12vh] w-[calc(100%-2rem)] max-w-[42rem]! translate-y-0 gap-0 overflow-hidden rounded-2xl! border-[var(--hairline)] bg-popover p-0 shadow-[var(--elevation-3),var(--bevel)]",
          className
        )}
        showCloseButton={showCloseButton}
      >
        {/* Title/description must live *inside* the content to name the dialog */}
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {/*
          cmdk parts read their state from the Command root's context. Rendering
          children straight into DialogContent leaves CommandInput with no store
          to subscribe to, which throws on mount.
        */}
        <Command
          loop
          className="rounded-2xl!"
          filter={(value, search) => {
            if (!search) return 1
            return value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }}
        >
          {children}
        </Command>

        {footer ? (
          <div className="flex items-center justify-between gap-4 border-t border-[var(--hairline)] bg-surface-2 px-4 py-2.5">
            {footer}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Borderless header field. The icon anchors it; a hairline closes it. */
function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--hairline)] px-4"
    >
      <SearchIcon
        className="size-[18px] shrink-0 text-muted-foreground"
        strokeWidth={1.5}
      />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          "h-full w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "max-h-[24rem] scroll-py-2 overflow-x-hidden overflow-y-auto overscroll-contain p-2 outline-none",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn(
        "py-12 text-center text-[13px] text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden pb-1 text-foreground not-first:pt-2",
        "**:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:pb-1.5",
        "**:[[cmdk-group-heading]]:font-mono **:[[cmdk-group-heading]]:text-[10px]",
        "**:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:tracking-[0.14em]",
        "**:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group-heading]]:uppercase",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-2 my-1 h-px bg-[var(--hairline)]", className)}
      {...props}
    />
  )
}

/**
 * Selected state is a raised surface with a brand marker on the leading edge —
 * the same language the sidebar's active item uses, so "where am I" reads the
 * same everywhere.
 */
function CommandItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-3 rounded-lg px-2.5 py-2",
        "text-[13px] outline-hidden select-none",
        "transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
        "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
        "data-selected:bg-surface-2 data-selected:text-foreground",
        "before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[2.5px] before:-translate-y-1/2 before:rounded-r-full before:bg-brand",
        "before:scale-y-0 before:opacity-0 before:transition-[transform,opacity] before:duration-200",
        "data-selected:before:scale-y-100 data-selected:before:opacity-100",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
    </CommandPrimitive.Item>
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto font-mono text-[11px] tracking-widest text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

/** Keycap used in the palette footer and search affordances. */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-[var(--hairline-strong)] bg-surface-1 px-1.5",
        "font-mono text-[10px] text-muted-foreground shadow-[var(--elevation-1)]",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
  Kbd,
}
