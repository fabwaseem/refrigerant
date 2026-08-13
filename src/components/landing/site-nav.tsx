"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Mark } from "./mark";

const LINKS = [
  { href: "#chain", label: "Chain of custody" },
  { href: "#ledger", label: "Ledger" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#roles", label: "Roles" },
] as const;

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    // Sentinel-based, so we never attach a scroll listener.
    const sentinel = document.getElementById("nav-sentinel");
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => setScrolled(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <div id="nav-sentinel" className="absolute top-0 h-px w-full" />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-5 sm:pt-6">
        <nav
          className={cn(
            "pointer-events-auto flex w-full max-w-3xl items-center gap-1 rounded-full p-1.5 transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]",
            scrolled
              ? "border border-white/10 bg-black/60 shadow-[0_8px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur-2xl"
              : "border border-transparent bg-transparent",
          )}
        >
          <Link
            href="/"
            className="group flex items-center gap-2.5 rounded-full py-1.5 pr-4 pl-3"
          >
            <Mark className="size-6 text-white transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:rotate-90" />
            <span className="text-[15px] font-medium tracking-tight text-white">
              Cryolith
            </span>
          </Link>

          <div className="ml-auto hidden items-center md:flex">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-full px-3.5 py-2 text-[13px] text-white/60 transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </div>

          <Link
            href="/sign-in"
            className="ml-auto hidden rounded-full px-4 py-2 text-[13px] text-white/70 transition-colors duration-300 hover:text-white md:ml-2 md:block"
          >
            Sign in
          </Link>

          <Link
            href="/dashboard"
            className="group ml-auto flex items-center gap-2 rounded-full bg-white py-1.5 pr-1.5 pl-4 text-[13px] font-medium text-black transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] md:ml-0"
          >
            <span className="whitespace-nowrap">Open platform</span>
            <span className="flex size-7 items-center justify-center rounded-full bg-black/8 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105 group-hover:bg-black/12">
              <ArrowUpRight />
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className="relative ml-1 flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 md:hidden"
          >
            <span
              className={cn(
                "absolute h-px w-4 bg-white transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
                open ? "translate-y-0 rotate-45" : "-translate-y-1",
              )}
            />
            <span
              className={cn(
                "absolute h-px w-4 bg-white transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
                open ? "translate-y-0 -rotate-45" : "translate-y-1",
              )}
            />
          </button>
        </nav>
      </header>

      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
            className="fixed inset-0 z-30 bg-black/90 backdrop-blur-3xl md:hidden"
          >
            <div className="flex h-full flex-col justify-center px-8">
              {LINKS.map((link, i) => (
                <motion.a
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.7,
                    delay: 0.08 + i * 0.06,
                    ease: [0.32, 0.72, 0, 1],
                  }}
                  className="border-b border-white/8 py-5 text-3xl font-medium tracking-tight text-white/90"
                >
                  {link.label}
                </motion.a>
              ))}
              <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.7,
                  delay: 0.08 + LINKS.length * 0.06,
                  ease: [0.32, 0.72, 0, 1],
                }}
                className="mt-10 flex flex-col gap-3"
              >
                <Link
                  href="/sign-in"
                  className="rounded-full border border-white/15 px-6 py-3.5 text-center text-[15px] text-white"
                >
                  Sign in
                </Link>
                <Link
                  href="/dashboard"
                  className="rounded-full bg-white px-6 py-3.5 text-center text-[15px] font-medium text-black"
                >
                  Open platform
                </Link>
              </motion.div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

function ArrowUpRight() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className="size-3.5"
      aria-hidden
      strokeWidth={1.5}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 11L11 5M11 5H6M11 5V10" />
    </svg>
  );
}
