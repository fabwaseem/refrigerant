"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/**
 * A small form kit for the administration screens.
 *
 * These six screens are the same shape — a disclosure holding a handful of fields
 * that call one server action — and writing that six times produces six subtly
 * different validation behaviours. The kit exists so the *fields* differ and nothing
 * else does.
 *
 * Deliberately not a schema-driven form builder: the fields are declared as JSX so a
 * one-off layout stays possible without fighting an abstraction.
 */

export type ActionResult =
  | { ok: true; message: string; id?: string; reference?: string }
  | { ok: false; error: string };

export type FieldSpec =
  | {
      kind: "text" | "number" | "date" | "email" | "datetime-local";
      name: string;
      label: string;
      placeholder?: string;
      hint?: string;
      required?: boolean;
      mono?: boolean;
      wide?: boolean;
      defaultValue?: string;
    }
  | {
      kind: "textarea";
      name: string;
      label: string;
      placeholder?: string;
      hint?: string;
      required?: boolean;
      wide?: boolean;
      defaultValue?: string;
    }
  | {
      kind: "select";
      name: string;
      label: string;
      options: { value: string; label: string; detail?: string }[];
      hint?: string;
      required?: boolean;
      wide?: boolean;
      defaultValue?: string;
      emptyMessage?: string;
    }
  | {
      kind: "checkbox";
      name: string;
      label: string;
      hint?: string;
      defaultValue?: boolean;
      wide?: boolean;
    };

export type FormValues = Record<string, string | boolean>;

function initialValues(fields: FieldSpec[]): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    values[field.name] =
      field.kind === "checkbox" ? (field.defaultValue ?? false) : (field.defaultValue ?? "");
  }
  return values;
}

/** A disclosure that opens into a form. Collapsed by default so lists stay readable. */
export function CreateForm({
  title,
  buttonLabel,
  submitLabel,
  fields,
  onSubmit,
  note,
  disabled,
  disabledReason,
}: {
  title: string;
  buttonLabel: string;
  submitLabel: string;
  fields: FieldSpec[];
  onSubmit: (values: FormValues) => Promise<ActionResult>;
  note?: ReactNode;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FormValues>(() => initialValues(fields));
  const [pending, start] = useTransition();

  const missing = fields.filter(
    (f) => "required" in f && f.required && !String(values[f.name] ?? "").trim(),
  );

  if (disabled) {
    return (
      <Panel title={title} bodyClassName="p-5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {disabledReason ?? "You do not have permission to add records here."}
        </p>
      </Panel>
    );
  }

  if (!open) {
    return (
      <Button
        variant="outline"
        className="h-9 gap-1.5 text-[13px]"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-3.5" strokeWidth={1.75} />
        {buttonLabel}
      </Button>
    );
  }

  return (
    <Panel
      title={title}
      bodyClassName="p-5"
      action={
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <X className="size-4" strokeWidth={1.5} />
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <div
            key={field.name}
            className={cn("space-y-1.5", field.wide && "sm:col-span-2")}
          >
            {field.kind === "checkbox" ? (
              <label className="flex cursor-pointer items-start gap-2.5 pt-5">
                <Checkbox
                  checked={Boolean(values[field.name])}
                  onCheckedChange={(checked: boolean) =>
                    setValues((v) => ({ ...v, [field.name]: checked }))
                  }
                />
                <span className="min-w-0">
                  <span className="block text-[13px]">{field.label}</span>
                  {field.hint ? (
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                      {field.hint}
                    </span>
                  ) : null}
                </span>
              </label>
            ) : (
              <>
                <Label htmlFor={field.name} className="text-[12px]">
                  {field.label}
                  {"required" in field && field.required ? (
                    <span className="ml-1 text-muted-foreground">*</span>
                  ) : null}
                </Label>

                {field.kind === "select" ? (
                  <>
                    <Select
                      value={(values[field.name] as string) || undefined}
                      onValueChange={(v: string | null) =>
                        setValues((prev) => ({ ...prev, [field.name]: v ?? "" }))
                      }
                    >
                      <SelectTrigger className="h-9 w-full text-[13px]">
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        {field.options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                            {option.detail ? (
                              <span className="ml-2 text-muted-foreground">
                                {option.detail}
                              </span>
                            ) : null}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {field.options.length === 0 && field.emptyMessage ? (
                      <p className="text-[11px] text-warning">{field.emptyMessage}</p>
                    ) : null}
                  </>
                ) : field.kind === "textarea" ? (
                  <Textarea
                    id={field.name}
                    placeholder={field.placeholder}
                    value={values[field.name] as string}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [field.name]: e.target.value }))
                    }
                    className="min-h-20 text-[13px]"
                  />
                ) : (
                  <Input
                    id={field.name}
                    type={field.kind === "number" ? "text" : field.kind}
                    inputMode={field.kind === "number" ? "decimal" : undefined}
                    placeholder={field.placeholder}
                    value={values[field.name] as string}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [field.name]: e.target.value }))
                    }
                    className={cn(
                      "h-9 text-[13px]",
                      field.mono && "font-mono",
                      field.kind === "number" && "text-right tabular-nums",
                    )}
                  />
                )}

                {field.hint ? (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {field.hint}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ))}
      </div>

      {note ? (
        <div className="mt-4 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
          {note}
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-2">
        <Button
          className="h-9 text-[13px]"
          disabled={pending || missing.length > 0}
          onClick={() =>
            start(async () => {
              const result = await onSubmit(values);
              if (!result.ok) {
                /* The service messages are written to be read; showing them verbatim
                   is more use than "something went wrong". */
                toast.error("Not saved", { description: result.error });
                return;
              }
              toast.success(result.message);
              setValues(initialValues(fields));
              setOpen(false);
              router.refresh();
            })
          }
        >
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
              Saving…
            </>
          ) : (
            submitLabel
          )}
        </Button>

        <Button
          variant="ghost"
          className="h-9 text-[13px]"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>

        {missing.length > 0 ? (
          <span className="text-[11px] text-muted-foreground">
            {missing.map((f) => f.label).join(", ")} required
          </span>
        ) : null}
      </div>
    </Panel>
  );
}

/** An inline control that fires one action — status changes, role changes. */
export function InlineAction({
  label,
  confirm,
  onRun,
  variant = "ghost",
}: {
  label: string;
  /** When set, the user must type a reason before the action runs. */
  confirm?: { prompt: string; minLength?: number };
  onRun: (reason?: string) => Promise<ActionResult>;
  variant?: "ghost" | "outline";
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const minLength = confirm?.minLength ?? 10;

  const run = () =>
    start(async () => {
      const result = await onRun(confirm ? reason : undefined);
      if (!result.ok) {
        toast.error("Not saved", { description: result.error });
        return;
      }
      toast.success(result.message);
      setAsking(false);
      setReason("");
      router.refresh();
    });

  if (confirm && asking) {
    return (
      <div className="flex flex-col gap-2">
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={confirm.prompt}
          className="min-h-16 text-[12px]"
        />
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[12px]"
            onClick={() => {
              setAsking(false);
              setReason("");
            }}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-7 text-[12px]"
            disabled={pending || reason.trim().length < minLength}
            onClick={run}
          >
            {label}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Button
      variant={variant}
      size="sm"
      className="h-7 text-[12px]"
      disabled={pending}
      onClick={() => (confirm ? setAsking(true) : run())}
    >
      {pending ? <Loader2 className="size-3 animate-spin" strokeWidth={1.5} /> : null}
      {label}
    </Button>
  );
}

/** A select that fires an action on change — used for role assignment. */
export function InlineSelect({
  value,
  options,
  onChange,
  disabled,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => Promise<ActionResult>;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <Select
      value={value}
      onValueChange={(v: string | null) => {
        if (!v || v === value) return;
        start(async () => {
          const result = await onChange(v);
          if (!result.ok) {
            toast.error("Not changed", { description: result.error });
            return;
          }
          toast.success(result.message);
          router.refresh();
        });
      }}
    >
      <SelectTrigger className="h-8 w-44 text-[12px]" disabled={disabled || pending}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
