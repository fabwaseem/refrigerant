import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Check } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { listOrganisations } from "@/server/queries/admin";
import { isFirstRun } from "@/server/admin";
import { db } from "@/db";
import { projectMember } from "@/db/schema";
import { eq } from "drizzle-orm";
import { SetupFlow } from "./setup-flow";

export const metadata: Metadata = { title: "Set up · Cryolith" };

/**
 * First-run setup — workflow W1.
 *
 * Deliberately **outside** `/dashboard`. That layout refuses every route when the
 * signed-in user has no project, which is correct for operational screens and fatal
 * for the one screen that creates a project: the deployment would be permanently
 * unable to onboard itself, reachable only by running the seed script.
 *
 * This is that escape hatch, and it closes behind you — once you hold a membership,
 * it redirects into the dashboard.
 */
export default async function SetupPage() {
  const user = await requireUser();

  const memberships = await db
    .select({ projectId: projectMember.projectId })
    .from(projectMember)
    .where(eq(projectMember.userId, user.id))
    .limit(1);

  /* Already set up. Nothing here would be useful, and leaving a live "create the
     first project" screen reachable invites a second one nobody meant to make. */
  if (memberships.length > 0) redirect("/dashboard");

  const [organisations, firstRun] = await Promise.all([listOrganisations(), isFirstRun()]);
  const proponents = organisations.filter((o) => o.organisationType === "proponent");

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col justify-center px-6 py-16">
      <div className="mb-8">
        <p className="eyebrow mb-3">
          {firstRun ? "First run" : "No project access"}
        </p>
        <h1 className="text-[28px] leading-tight font-medium tracking-tight">
          {firstRun ? "Set up your first project" : "You are not on a project yet"}
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
          {firstRun ? (
            <>
              Signed in as {user.email}. Nothing exists yet, so there is nothing to grant
              you access to — create the proponent organisation and its project, and you
              become that project&rsquo;s administrator.
            </>
          ) : (
            <>
              Signed in as {user.email}. Projects exist, but none of them lists you as a
              member. Ask an administrator to add you — or create your own below.
            </>
          )}
        </p>
      </div>

      <SetupFlow
        proponents={proponents.map((o) => ({ id: o.id, name: o.tradingName ?? o.legalName }))}
      />

      <div className="mt-8 border-t pt-6 text-[12px] leading-relaxed text-muted-foreground">
        <p className="mb-2 flex items-start gap-2">
          <Check className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
          The project is created with default tolerances, which you can change afterwards
          on the configuration screen. They apply to future comparisons only.
        </p>
        <p className="flex items-start gap-2">
          <Check className="mt-px size-3.5 shrink-0" strokeWidth={1.75} />
          The methodology and its version become permanent once any material is
          recorded — they decide which GWP figures and eligibility rules apply.
        </p>
        <p className="mt-4">
          <Link href="/" className="underline-offset-4 hover:underline">
            Back to the site
          </Link>
        </p>
      </div>
    </main>
  );
}
