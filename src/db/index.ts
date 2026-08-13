import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Database connection.
 *
 * Deliberately lazy. Next.js statically analyses route modules at build time, so
 * connecting — or even validating DATABASE_URL — at module scope breaks `next build`
 * on any machine without database credentials, including CI. Nothing here touches the
 * environment until the first query.
 *
 * The pool is also cached on globalThis in development: Next re-evaluates modules on
 * every edit, and a pool per evaluation exhausts Postgres connections within a few saves.
 */
declare global {
  var __refrigerantPool: Pool | undefined;
}

let activePool: Pool | undefined;

export function getPool(): Pool {
  if (activePool) return activePool;

  if (globalThis.__refrigerantPool) {
    activePool = globalThis.__refrigerantPool;
    return activePool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill it in " +
        "(see README → Database setup).",
    );
  }

  activePool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  if (process.env.NODE_ENV !== "production") {
    globalThis.__refrigerantPool = activePool;
  }

  return activePool;
}

let instance: NodePgDatabase<typeof schema> | undefined;

function resolve(): NodePgDatabase<typeof schema> {
  instance ??= drizzle(getPool(), { schema, casing: "snake_case" });
  return instance;
}

/** Behaves exactly like a Drizzle instance; connects on first property access. */
export const db = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_target, property, receiver) {
    const target = resolve();
    const value = Reflect.get(target, property, receiver);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

/** Scripts must close the pool or the process hangs. */
export async function closeDb(): Promise<void> {
  if (activePool) {
    await activePool.end();
    activePool = undefined;
    globalThis.__refrigerantPool = undefined;
  }
}

export type Database = NodePgDatabase<typeof schema>;
export { schema };
