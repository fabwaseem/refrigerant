import { FileText, Image as ImageIcon, MapPin, PenLine } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "./page-shell";

/**
 * Normalised evidence item.
 *
 * Structural rather than tied to either source, so DB-backed screens and the
 * screens still reading the seeded module can share one component while the
 * migration runs phase by phase.
 */
export type EvidenceItem = {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
  checksum: string;
};

/** Maps an `evidence_file` row onto the shape above. */
export function fromEvidenceRow(row: {
  id: string;
  documentType: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  uploadedByName: string | null;
  uploadedAt: Date;
  checksumSha256: string;
}): EvidenceItem {
  return {
    id: row.id,
    kind: row.documentType
      .split("_")
      .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(" "),
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: Number(row.fileSize),
    uploadedBy: row.uploadedByName ?? "—",
    uploadedAt: row.uploadedAt.toISOString(),
    checksum: row.checksumSha256,
  };
}

function iconFor(kind: string) {
  if (kind.includes("photo")) return ImageIcon;
  if (kind === "GPS record") return MapPin;
  if (kind === "Technician attestation") return PenLine;
  return FileText;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Evidence attached to a record. Files are represented by their metadata and
 * checksum rather than a rendered preview — this build has no object storage
 * behind it, and showing a stand-in image would misrepresent what is on file.
 */
export function EvidenceList({ items }: { items: EvidenceItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No evidence attached"
        detail="Required evidence must be captured before this record can be accepted."
      />
    );
  }

  return (
    <ul className="space-y-1.5">
      {items.map((item) => {
        const Icon = iconFor(item.kind);
        return (
          <li
            key={item.id}
            className="flex items-start gap-3 rounded-lg border bg-background p-2.5 transition-colors duration-200 hover:bg-accent/50"
          >
            <span className="grid-field flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted text-foreground/20">
              <Icon className="size-4 text-muted-foreground" strokeWidth={1.5} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium">
                {item.kind}
              </span>
              <span className="block truncate font-mono text-[11px] text-muted-foreground">
                {item.filename}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                {formatBytes(item.sizeBytes)} · {item.uploadedBy} ·{" "}
                {formatDateTime(item.uploadedAt)}
              </span>
            </span>
            <span
              className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:block"
              title="SHA-256 prefix"
            >
              {item.checksum.slice(0, 8)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
