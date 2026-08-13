import { requireProjectAccess } from "@/lib/auth/session";
import { buildVerificationPackage } from "@/server/reports";

/**
 * The verification package — REQ-79.
 *
 * Streaming this is deliberately not attempted: the archive has to be complete before
 * its manifest can state whether it *is* complete, and a half-written package that
 * claims completeness would be worse than a slow download.
 */
export async function GET(request: Request) {
  const projectId = new URL(request.url).searchParams.get("project");
  if (!projectId) {
    return new Response("A project is required", { status: 400 });
  }

  try {
    const access = await requireProjectAccess(projectId);
    const built = await buildVerificationPackage(access);

    return new Response(new Uint8Array(built.archive), {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${built.filename}"`,
        "Content-Length": String(built.archive.length),
        /* Surfaced in the response so a caller scripting this can tell a complete
           package from an incomplete one without unpacking it first. */
        "X-Package-Complete": built.manifest.complete ? "true" : "false",
        "X-Package-Evidence-Verified": `${built.manifest.evidence.verified}/${built.manifest.evidence.total}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const status = (error as { status?: number }).status;
    const message = error instanceof Error ? error.message : "Package build failed";

    if (status === 401) return new Response(message, { status: 401 });
    if (status === 403 || message.includes("does not hold")) {
      return new Response(message, { status: 403 });
    }
    return new Response(message, { status: 500 });
  }
}
