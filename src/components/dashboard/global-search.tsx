"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

export type SearchEntry = {
  id: string;
  label: string;
  kind: string;
  detail: string;
  href: string;
};

/**
 * Global search across operational entities (UI/UX Spec §25). A verifier
 * given a bare reference — "C-0081", "R-0198" — must be able to reach the
 * record without knowing which register it lives in.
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
        className="flex h-9 w-full items-center gap-2.5 rounded-lg border bg-card px-3 text-left text-[13px] text-muted-foreground transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-accent md:w-72 lg:w-96"
      >
        <Search className="size-4 shrink-0" strokeWidth={1.5} />
        <span className="flex-1 truncate">Search containers, recoveries…</span>
        <kbd className="hidden shrink-0 rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
          ⌘K
        </kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search containers, recoveries, samples, shipments and destruction batches"
      >
        <CommandInput placeholder="Type a reference, technician or site…" />
        <CommandList>
          <CommandEmpty>No matching records.</CommandEmpty>
          {Object.entries(groups).map(([kind, items]) => (
            <CommandGroup key={kind} heading={kind}>
              {items.map((entry) => (
                <CommandItem
                  key={entry.id}
                  value={`${entry.label} ${entry.detail} ${entry.kind}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(entry.href);
                  }}
                  className="gap-3"
                >
                  <span className="font-mono text-[12px] tabular-nums">
                    {entry.label}
                  </span>
                  <span className="truncate text-[12px] text-muted-foreground">
                    {entry.detail}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
