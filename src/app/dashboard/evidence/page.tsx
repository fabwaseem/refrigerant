import type { Metadata } from "next";
import Link from "next/link";
import { Page, PageHeader, Panel, EmptyState } from "@/components/dashboard/page-shell";
import { StatusBadge } from "@/components/status-badge";
import { requireDashboardContext } from "@/server/context";
import { listEvidence } from "@/server/queries/admin";
import { humanise } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Evidence" };

const HREF_BY_TYPE: Record<string, (label: string) => string> = {
  recovery_event: (label) => `/dashboard/recoveries/${label}`,
  container: (label) => `/dashboard/containers/${label}`,
  sample: (label) => `/dashboard/samples/${label}`,
  shipment: (label) => `/dashboard/shipments/${label}`,
  destruction_event: (label) => `/dashboard/destruction/${label}`,
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Live data — the evidence index (REQ-71/72).
 *
 * The checksum is shown rather than a preview because it is the thing that matters: a
 * reviewer re-computes it against the file in the verification package, and a
 * rendered thumbnail proves nothing about what is on file.
 */
export default async function EvidencePage() {
  const { activeProject } = await requireDashboardContext();
  const files = await listEvidence(activeProject.id);

  const active = files.filter((f) => f.status === "active");
  const bytes = active.reduce((sum, f) => sum + Number(f.fileSize), 0);

  return (
    <Page>
      <PageHeader
        title="Evidence"
        meta={
          files.length === 0
            ? "No evidence on file yet"
            : `${active.length} active files · ${formatBytes(bytes)}${
                files.length !== active.length
                  ? ` · ${files.length - active.length} superseded`
                  : ""
              }`
        }
      />

      <Panel bodyClassName="p-0">
        {files.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="Nothing attached yet"
              detail="Photographs, laboratory reports, transport documents and destruction certificates appear here as they are captured against records."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b">
                  {["Document", "Attached to", "Uploaded", "Size", "SHA-256", "Status"].map(
                    (h, i) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[11px] font-medium tracking-[0.04em] whitespace-nowrap text-muted-foreground uppercase ${
                          i === 3 ? "text-right" : "text-left"
                        }`}
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {files.map((file) => {
                  const href =
                    file.entityLabel && HREF_BY_TYPE[file.entityType]
                      ? HREF_BY_TYPE[file.entityType](file.entityLabel)
                      : null;

                  return (
                    <tr key={file.id} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5">
                        <span className="block text-[12px] font-medium">
                          {humanise(file.documentType)}
                        </span>
                        <span className="block font-mono text-[11px] text-muted-foreground">
                          {file.filename}
                          {file.version > 1 ? ` · v${file.version}` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        {href ? (
                          <Link
                            href={href}
                            className="font-mono text-[12px] underline-offset-4 hover:underline"
                          >
                            {file.entityLabel}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">
                            {humanise(file.entityType)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {formatDateTime(new Date(file.uploadedAt).toISOString())}
                        {file.uploadedBy ? (
                          <span className="block text-[11px]">{file.uploadedBy}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums">
                        {formatBytes(Number(file.fileSize))}
                      </td>
                      <td
                        className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground"
                        title={file.checksum}
                      >
                        {file.checksum.slice(0, 16)}…
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={humanise(file.status)} dot={false} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          Files are never replaced in place. A correction uploads a new version and the
          original is retained (REQ-73), which is why superseded rows stay listed. Every
          checksum here can be re-computed against the copy in the verification package.
        </p>
      </Panel>
    </Page>
  );
}
