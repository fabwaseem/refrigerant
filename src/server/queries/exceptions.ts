import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { exception } from "@/db/schema";

/** Severity order for the queue: worst first (LINEAGE spec §4.4). */
const SEVERITY_RANK: Record<string, number> = {
  blocking: 0,
  material: 1,
  warning: 2,
  informational: 3,
};

export async function getOpenExceptions(projectId: string) {
  const rows = await db
    .select()
    .from(exception)
    .where(and(eq(exception.projectId, projectId), ne(exception.status, "resolved")))
    .orderBy(desc(exception.detectedAt));

  return rows.sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9),
  );
}

/** Anything of this severity refuses a reporting-period lock. */
export async function countBlockingExceptions(projectId: string): Promise<number> {
  const rows = await getOpenExceptions(projectId);
  return rows.filter((r) => r.severity === "material" || r.severity === "blocking").length;
}
