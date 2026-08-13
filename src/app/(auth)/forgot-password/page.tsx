import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <Link
        href="/sign-in"
        className="mb-8 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" strokeWidth={1.5} />
        Back to sign in
      </Link>

      <header>
        <h1 className="text-[26px] font-medium tracking-[-0.025em]">
          Reset password
        </h1>
        <p className="mt-2 text-[13px] text-muted-foreground">
          We&apos;ll send a single-use reset link to your work email.
        </p>
      </header>

      <ForgotPasswordForm />
    </>
  );
}
