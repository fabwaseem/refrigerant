import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { evidenceFile } from "@/db/schema";
import { getStorage, LocalStorageDriver } from "@/lib/storage";
import { getProjectRole, requireUser } from "@/lib/auth/session";

/**
 * Evidence download.
 *
 * Two independent gates, because either alone is insufficient:
 *
 *  1. the URL signature must be valid and unexpired — so a leaked path is useless;
 *  2. the caller must still hold access to the owning project — so a valid URL shared
 *     with an outsider is also useless.
 *
 * Plan §18: signed URLs for private evidence, and server-side authorisation.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("signature");

  if (!key || !signature || !Number.isFinite(expires)) {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const storage = getStorage();
  if (!(storage instanceof LocalStorageDriver)) {
    return NextResponse.json(
      { error: "This route serves the local driver only" },
      { status: 501 },
    );
  }

  if (!storage.verify(key, expires, signature)) {
    return NextResponse.json({ error: "Link is invalid or expired" }, { status: 403 });
  }

  const [record] = await db
    .select({
      projectId: evidenceFile.projectId,
      filename: evidenceFile.filename,
      mimeType: evidenceFile.mimeType,
    })
    .from(evidenceFile)
    .where(eq(evidenceFile.storageKey, key))
    .limit(1);

  if (!record) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const role = await getProjectRole(user.id, record.projectId);
  if (!role) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await storage.get(key);

  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": record.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(record.filename)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
