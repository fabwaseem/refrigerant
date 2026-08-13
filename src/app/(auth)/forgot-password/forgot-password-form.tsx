"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, ArrowRight, MailCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/field-error";

const schema = z.object({
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
});

type Values = z.infer<typeof schema>;

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: Values) {
    await new Promise((r) => setTimeout(r, 700));
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <div className="mt-9 rounded-2xl border bg-card p-6">
        <span className="flex size-10 items-center justify-center rounded-xl bg-success-muted">
          <MailCheck className="size-4 text-success" strokeWidth={1.5} />
        </span>
        <h2 className="mt-5 text-[15px] font-medium tracking-tight">
          Check your inbox
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          If an account exists for{" "}
          <span className="font-medium text-foreground">{sentTo}</span>, a reset
          link is on its way. The link expires in 30 minutes and can be used once.
        </p>
        <button
          type="button"
          onClick={() => setSentTo(null)}
          className="mt-5 text-[13px] font-medium underline-offset-4 hover:underline"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-9 space-y-5" noValidate>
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

      <Button
        type="submit"
        disabled={isSubmitting}
        className="group h-11 w-full rounded-full text-[14px]"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" strokeWidth={1.5} />
            Sending…
          </>
        ) : (
          <>
            Send reset link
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
