import { CircleAlert } from "lucide-react";

/** Inline validation message. Never rendered as a lone red border. */
export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="flex items-center gap-1.5 text-[12px] text-critical"
    >
      <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.5} />
      {message}
    </p>
  );
}
