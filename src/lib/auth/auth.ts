import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";

/**
 * Better Auth configuration.
 *
 * Identity lives in our own Postgres so that audit rows can reference users by foreign
 * key forever — a compliance system cannot have its actor records disappear when an
 * external identity provider is churned.
 */
export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),

  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3333",

  emailAndPassword: {
    enabled: true,
    /* Field technicians choose weak passwords on phones; the floor is worth having. */
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: true,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },

  /** Our own columns on `user`, declared so the adapter maps them. */
  user: {
    additionalFields: {
      organisationId: { type: "string", required: false, input: false },
      status: { type: "string", required: false, input: false, defaultValue: "active" },
      lastLoginAt: { type: "date", required: false, input: false },
    },
  },

  /* Better Auth generates the identifiers. `user.id` is a bare `text` column with no
     database default, so delegating generation to Postgres would insert null. */

  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
