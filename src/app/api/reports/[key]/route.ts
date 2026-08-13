import { requireProjectAccess } from "@/lib/auth/session";
import { REPORTS, renderReport, type ReportKey } from "@/server/reports";

/**
 * CSV export of a single register.
 *
 * A route rather than a server action because the browser has to receive a file: an
 * action returns a value, and turning that into a download means building a blob on
 * the client from data that already crossed the wire once.
 *
 * The project comes from the query string but is *authorised* by `requireProjectAccess`,
 * so passing someone else's project id yields a 403 rather than their data.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;

  if (!(key in REPORTS)) {
    return new Response("Unknown report", { status: 404 });
  }

  const projectId = new URL(request.url).searchParams.get("project");
  if (!projectId) {
    return new Response("A project is required", { status: 400 });
  }

  try {
    const access = await requireProjectAccess(projectId);
    const report = await renderReport(access, key as ReportKey);

    return new Response(report.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${report.filename}"`,
        /* An export is a snapshot of live data; caching it would hand back numbers
           that have since moved. */
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

function errorResponse(error: unknown): Response {
  const status = (error as { status?: number }).status;
  const message = error instanceof Error ? error.message : "Export failed";

  if (status === 401) return new Response(message, { status: 401 });
  if (status === 403 || message.includes("does not hold")) {
    return new Response(message, { status: 403 });
  }
  return new Response(message, { status: 500 });
}
