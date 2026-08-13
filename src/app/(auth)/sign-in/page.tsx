import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <header>
        <h1 className="text-[26px] font-medium tracking-[-0.025em]">Sign in</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">
          Access your projects, containers and reporting periods.
        </p>
      </header>

      {/* The form reads `?next=` to return the visitor where they were heading,
          and useSearchParams needs a boundary to prerender the shell. */}
      <Suspense fallback={<div className="mt-9 h-[22rem]" />}>
        <SignInForm />
      </Suspense>

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        Need an account?{" "}
        <Link
          href="/sign-up"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Request access
        </Link>
      </p>
    </>
  );
}
