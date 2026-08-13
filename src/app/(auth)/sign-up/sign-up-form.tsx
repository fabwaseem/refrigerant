"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signUp } from "@/lib/auth/client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldError } from "@/components/field-error";

/** Mirrors the role set in the MVP plan §5. */
const ROLES = [
  { value: "technician", label: "Field technician" },
  { value: "facility", label: "Facility operator" },
  { value: "lab", label: "Laboratory / QA" },
  { value: "manager", label: "Project manager" },
  { value: "admin", label: "Administrator" },
  { value: "verifier", label: "Auditor / verifier" },
] as const;

const schema = z.object({
  fullName: z.string().min(2, "Enter your full name"),
  organisation: z.string().min(2, "Enter your organisation"),
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
  role: z.string().min(1, "Select the role you need"),
  password: z
    .string()
    .min(10, "Use at least 10 characters")
    .regex(/[0-9]/, "Include at least one number"),
  terms: z.literal(true, { message: "You must accept the terms to continue" }),
});

type Values = z.infer<typeof schema>;

export function SignUpForm() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: "",
      organisation: "",
      email: "",
      role: "",
      password: "",
      terms: false as unknown as true,
    },
  });

  const password = watch("password") ?? "";

  async function onSubmit(values: Values) {
    setFormError(null);

    const { error } = await signUp.email({
      email: values.email,
      password: values.password,
      name: values.fullName,
    });

    if (error) {
      setFormError(
        error.message ?? "That account could not be created. It may already exist.",
      );
      return;
    }

    /* The account exists but holds no project membership yet — an administrator
       grants the requested role. The dashboard says so on arrival. */
    toast.success("Account created", {
      description: `An administrator must grant ${values.email} access to a project.`,
    });
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-9 space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            autoComplete="name"
            placeholder="Ahmed Khan"
            aria-invalid={!!errors.fullName}
            {...register("fullName")}
          />
          <FieldError message={errors.fullName?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="organisation">Organisation</Label>
          <Input
            id="organisation"
            autoComplete="organization"
            placeholder="Gulf Cooling Services"
            aria-invalid={!!errors.organisation}
            {...register("organisation")}
          />
          <FieldError message={errors.organisation?.message} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Work email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="ahmed.khan@partner.ae"
          aria-invalid={!!errors.email}
          {...register("email")}
        />
        <FieldError message={errors.email?.message} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="role">Requested role</Label>
        <Select
          onValueChange={(v: string | null) =>
            setValue("role", v ?? "", { shouldValidate: true })
          }
        >
          <SelectTrigger id="role" className="w-full" aria-invalid={!!errors.role}>
            <SelectValue placeholder="Select a role" />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((role) => (
              <SelectItem key={role.value} value={role.value}>
                {role.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError message={errors.role?.message} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Input
            id="password"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 10 characters"
            className="pr-10"
            aria-invalid={!!errors.password}
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
          >
            {visible ? (
              <EyeOff className="size-4" strokeWidth={1.5} />
            ) : (
              <Eye className="size-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
        <PasswordMeter value={password} />
        <FieldError message={errors.password?.message} />
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
        <Checkbox
          className="mt-0.5"
          checked={watch("terms") === true}
          onCheckedChange={(c) =>
            setValue("terms", (c === true) as true, { shouldValidate: true })
          }
        />
        <span>
          I understand that my actions in this platform are permanently recorded
          in the project audit log.
        </span>
      </label>
      <FieldError message={errors.terms?.message} />

      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-critical/30 bg-critical-muted px-3 py-2.5 text-[12px] text-critical-foreground dark:text-critical"
        >
          {formError}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={isSubmitting}
        className="group h-11 w-full rounded-full text-[14px]"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Submitting…
          </>
        ) : (
          <>
            Request access
            <ArrowRight
              className="size-4 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5"
              strokeWidth={1.5}
            />
          </>
        )}
      </Button>
    </form>
  );
}

/** Four-segment strength readout — no score theatre, just what's missing. */
function PasswordMeter({ value }: { value: string }) {
  const checks = [
    value.length >= 10,
    /[0-9]/.test(value),
    /[a-z]/.test(value) && /[A-Z]/.test(value),
    /[^A-Za-z0-9]/.test(value),
  ];
  const score = checks.filter(Boolean).length;
  const tone =
    score <= 1 ? "bg-critical" : score === 2 ? "bg-warning" : score === 3 ? "bg-info" : "bg-success";

  return (
    <div className="flex items-center gap-2 pt-0.5">
      <div className="flex flex-1 gap-1">
        {checks.map((_, i) => (
          <span
            key={i}
            className={`h-[3px] flex-1 rounded-full transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              value && i < score ? tone : "bg-border"
            }`}
          />
        ))}
      </div>
      <span className="w-16 text-right text-[11px] text-muted-foreground">
        {!value ? "" : score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong"}
      </span>
    </div>
  );
}
