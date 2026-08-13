import { and, eq } from "drizzle-orm";
import { closeDb, db } from "./index";
import { organisation, project, projectMember, user as userTable } from "./schema";
import { auth } from "@/lib/auth/auth";

/**
 * Creates (or repairs) the bootstrap administrator.
 *
 * A fresh deployment has a schema and no way in. This is that way in — and because it
 * is the only account that can create other accounts, it is the highest-value
 * credential in the system.
 *
 * The password is read from the environment and never generated, printed, defaulted, or
 * logged. A generated password has to be shown somewhere to be usable, and "somewhere"
 * on a hosted deployment means the build log, which is retained and readable by anyone
 * with project access. Requiring it costs one environment variable and removes that
 * whole class of problem.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... pnpm db:create-admin
 *
 * Idempotent, and the usual second run needs no password: an existing account is
 * granted admin on every project rather than duplicated, which is exactly what you
 * want after seeding a project that did not exist the first time.
 */

function requireEnv(name: string, hint: string): string {
  const value = process.env[name];
  if (!value?.trim()) {
    console.error(`\n${name} is not set.\n`);
    console.error(hint);
    console.error("");
    process.exit(1);
  }
  return value.trim();
}

/** Same standard the preflight applies — length alone is not strength. */
function assertStrong(password: string) {
  const distinct = new Set(password).size;
  if (password.length < 12 || distinct < 8) {
    console.error(
      `\nADMIN_PASSWORD is ${password.length} characters with ${distinct} distinct — too weak.\n`,
    );
    console.error("This account can create every other account and read every record.");
    console.error("Generate one with:  openssl rand -base64 24\n");
    process.exit(1);
  }
}

async function main() {
  const email = requireEnv(
    "ADMIN_EMAIL",
    "Set it to the address that should own this deployment:\n" +
      "  ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... pnpm db:create-admin",
  ).toLowerCase();

  const name = process.env.ADMIN_NAME?.trim() || "System Administrator";

  console.log(`\nBootstrap administrator: ${email}\n`);

  /* ---------------- The account ---------------- */
  const [existing] = await db
    .select({ id: userTable.id, status: userTable.status })
    .from(userTable)
    .where(eq(userTable.email, email))
    .limit(1);

  let userId: string;

  if (existing) {
    /* No password needed to re-run.
     *
     * The common second invocation is "grant this account admin on the project that
     * now exists". Demanding a password for that would put the highest-value
     * credential in the system into shell history for no benefit — it is not
     * verified against anything here, and the existing one is never touched. */
    userId = existing.id;
    console.log("  · account already exists — password not required, and unchanged");
  } else {
    const password = requireEnv(
      "ADMIN_PASSWORD",
      "Generate one with:  openssl rand -base64 24\n" +
        "Then:  ADMIN_EMAIL=... ADMIN_PASSWORD=... pnpm db:create-admin",
    );

    assertStrong(password);

    /* Through Better Auth, so the password is hashed by the same code path a real
       sign-up uses. Inserting the row directly would store something the sign-in
       endpoint cannot verify. */
    await auth.api.signUpEmail({ body: { email, password, name } });

    const [created] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, email))
      .limit(1);

    if (!created) throw new Error("Better Auth reported success but wrote no user row");
    userId = created.id;
    console.log("  ✓ account created");
  }

  /* ---------------- Organisation ---------------- */
  const [proponent] = await db
    .select({ id: organisation.id, name: organisation.legalName })
    .from(organisation)
    .where(eq(organisation.organisationType, "proponent"))
    .limit(1);

  await db
    .update(userTable)
    .set({ status: "active", organisationId: proponent?.id ?? null, name })
    .where(eq(userTable.id, userId));

  console.log(
    proponent
      ? `  ✓ active, attached to ${proponent.name}`
      : "  ✓ active (no proponent organisation yet — attach one later)",
  );

  /* ---------------- Membership on every project ---------------- */
  const projects = await db
    .select({ id: project.id, code: project.projectCode })
    .from(project);

  if (projects.length === 0) {
    console.log("\n  · no projects exist yet.");
    console.log("    Run `pnpm db:seed` to create the demo project, or create one in the app.");
  }

  for (const p of projects) {
    const [membership] = await db
      .select({ id: projectMember.id, role: projectMember.role })
      .from(projectMember)
      .where(and(eq(projectMember.projectId, p.id), eq(projectMember.userId, userId)))
      .limit(1);

    if (membership?.role === "admin") {
      console.log(`  · already admin on ${p.code}`);
      continue;
    }

    await db
      .insert(projectMember)
      .values({
        projectId: p.id,
        userId,
        role: "admin",
        status: "active",
      })
      .onConflictDoUpdate({
        target: [projectMember.projectId, projectMember.userId],
        set: { role: "admin", status: "active" },
      });

    console.log(`  ✓ admin on ${p.code}`);
  }

  console.log("\nSign in with that email and the password you supplied.");
  console.log("Nothing about it has been written to this log.\n");

  await closeDb();
}

main().catch(async (error) => {
  console.error("\nCould not create the administrator:\n", error);
  await closeDb();
  process.exit(1);
});
