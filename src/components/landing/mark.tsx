import { cn } from "@/lib/utils";

/**
 * Cryolith mark — a cylinder cross-section (hexagon) with the custody path
 * traced through it: material enters at the top, is held, and descends to a
 * single terminal node. Geometric, no gradients, legible at 16px.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={cn("size-6", className)}
    >
      <path
        d="M12 1.6 21 6.8v10.4L12 22.4 3 17.2V6.8L12 1.6Z"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinejoin="round"
        opacity={0.45}
      />
      <path
        d="M12 6v4.2a2 2 0 0 0 1 1.73l2.1 1.21A2 2 0 0 1 16.1 15v3"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="6" r="1.6" fill="currentColor" />
      <circle cx="16.1" cy="18" r="1.6" fill="currentColor" />
    </svg>
  );
}
