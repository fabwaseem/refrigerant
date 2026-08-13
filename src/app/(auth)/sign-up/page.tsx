import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Request access" };

export default function SignUpPage() {
  return (
    <>
      <header>
        <h1 className="text-[26px] font-medium tracking-[-0.025em]">
          Request access
        </h1>
        <p className="mt-2 text-[13px] text-muted-foreground">
          Accounts are provisioned against an organisation and a project role.
        </p>
      </header>

      <SignUpForm />

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/sign-in"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
