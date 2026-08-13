"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  ClipboardList,
  Container as ContainerIcon,
  FlaskConical,
  Truck,
  Flame,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
  type LucideIcon,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Kbd,
} from "@/components/ui/command";

export type SearchEntry = {
  id: string;
  label: string;
  kind: string;
  detail: string;
  href: string;
};

/** Each register gets its own mark so the eye sorts results before reading. */
const KIND_ICON: Record<string, LucideIcon> = {
  Containers: ContainerIcon,
  Recoveries: ClipboardList,
  Samples: FlaskConical,
  Shipments: Truck,
  Destruction: Flame,
};

/**
 * Global search across operational entities (UI/UX Spec §25). A verifier given
 * a bare reference — "C-0081", "R-0198" — must be able to reach the record
 * without knowing which register it lives in.
 */
export function GlobalSearch({ entries }: { entries: SearchEntry[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const groups = entries.reduce<Record<string, SearchEntry[]>>((acc, entry) => {
    (acc[entry.kind] ??= []).push(entry);
    return acc;
  }, {});

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex h-9 w-full items-center gap-2.5 rounded-md border border-[var(--hairline-strong)] bg-surface-2 px-3 text-left text-[13px] text-muted-foreground shadow-[var(--inset-well)] transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-[color-mix(in_oklch,var(--hairline-strong),var(--foreground)_12%)] hover:bg-surface-1 md:w-72 lg:w-96"
      >
        <Search
          className="size-4 shrink-0 transition-colors group-hover:text-foreground"
          strokeWidth={1.5}
        />
        <span className="flex-1 truncate">Search containers, recoveries…</span>
        <Kbd className="hidden shrink-0 sm:inline-flex">⌘K</Kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search containers, recoveries, samples, shipments and destruction batches"
        footer={
          <>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Kbd>
                  <ArrowUp className="size-2.5" strokeWidth={2.5} />
                </Kbd>
                <Kbd>
                  <ArrowDown className="size-2.5" strokeWidth={2.5} />
                </Kbd>
                Navigate
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Kbd>
                  <CornerDownLeft className="size-2.5" strokeWidth={2.5} />
                </Kbd>
                Open
              </span>
              <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
                <Kbd>esc</Kbd>
                Close
              </span>
            </div>
            <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              {entries.length} records
            </span>
          </>
        }
      >
        <CommandInput placeholder="Search a reference, technician or site…" />
        <CommandList>
          <CommandEmpty>
            No record matches that reference.
            <span className="mt-1.5 block text-[12px] text-muted-foreground/70">
              Try a container code, recovery ID or technician name.
            </span>
          </CommandEmpty>

          {Object.entries(groups).map(([kind, items]) => {
            const Icon = KIND_ICON[kind] ?? ClipboardList;
            return (
              <CommandGroup key={kind} heading={kind}>
                {items.map((entry) => (
                  <CommandItem
                    key={entry.id}
                    value={`${entry.label} ${entry.detail} ${entry.kind}`}
                    onSelect={() => {
                      setOpen(false);
                      router.push(entry.href);
                    }}
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[var(--hairline)] bg-surface-2 text-muted-foreground transition-colors group-data-selected/command-item:border-brand/25 group-data-selected/command-item:bg-brand-muted group-data-selected/command-item:text-brand">
                      <Icon className="size-3.5" strokeWidth={1.5} />
                    </span>

                    <span className="w-20 shrink-0 font-mono text-[12px] font-medium tabular-nums">
                      {entry.label}
                    </span>

                    <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                      {entry.detail}
                    </span>

                    <CornerDownLeft
                      className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-data-selected/command-item:opacity-100"
                      strokeWidth={1.5}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
        </CommandList>
      </CommandDialog>
    </>
  );
}
