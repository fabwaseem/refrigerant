import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { evidenceFile } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { buildStorageKey, getStorage } from "@/lib/storage";
import type { SessionUser } from "@/lib/auth/session";

/**
 * Evidence intake.
 *
 * Two rules from plan §11.2 shape this module:
 *
 *  - the checksum is computed from the bytes we actually wrote, never supplied by the
 *    client, or it proves nothing;
 *  - a file is never replaced in place. Uploading a replacement supersedes the previous
 *    row and keeps it (REQ-73), so the history of what an auditor saw stays intact.
 */

/** Accepted types. Anything else is rejected before it reaches storage (plan §18). */
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  "application/json",
  "text/csv",
]);

const MAX_BYTES = 25 * 1024 * 1024;

export type UploadEvidenceInput = {
  projectId: string;
  entityType: string;
  entityId: string;
  documentType: string;
  filename: string;
  contentType: string;
  body: Buffer;
  actor: SessionUser;
  /** When set, the new file supersedes this one instead of standing alone. */
  supersedesId?: string;
};

export class EvidenceRejected extends Error {
  readonly status = 400;
}

export async function uploadEvidence(input: UploadEvidenceInput) {
  if (!ALLOWED_MIME.has(input.contentType)) {
    throw new EvidenceRejected(`File type "${input.contentType}" is not accepted`);
  }
  if (input.body.byteLength === 0) {
    throw new EvidenceRejected("File is empty");
  }
  if (input.body.byteLength > MAX_BYTES) {
    throw new EvidenceRejected(
      `File exceeds the ${Math.round(MAX_BYTES / 1024 / 1024)} MB limit`,
    );
  }

  const storage = getStorage();
  const key = buildStorageKey(input);

  // Write the object first: an orphaned object is recoverable, a row pointing at a
  // file that was never written is not.
  const stored = await storage.put({
    key,
    body: input.body,
    contentType: input.contentType,
  });

  try {
    return await db.transaction(async (tx) => {
      let version = 1;

      if (input.supersedesId) {
        const [previous] = await tx
          .select({ version: evidenceFile.version })
          .from(evidenceFile)
          .where(eq(evidenceFile.id, input.supersedesId))
          .limit(1);

        if (!previous) throw new EvidenceRejected("Superseded file does not exist");
        version = previous.version + 1;

        await tx
          .update(evidenceFile)
          .set({ status: "superseded" })
          .where(eq(evidenceFile.id, input.supersedesId));
      }

      const [row] = await tx
        .insert(evidenceFile)
        .values({
          projectId: input.projectId,
          entityType: input.entityType,
          entityId: input.entityId,
          documentType: input.documentType as never,
          filename: input.filename,
          storageKey: stored.key,
          mimeType: input.contentType,
          fileSize: stored.size,
          checksumSha256: stored.checksumSha256,
          uploadedBy: input.actor.id,
          uploadedByName: input.actor.name,
          version,
          supersedesId: input.supersedesId ?? null,
        })
        .returning();

      await recordAudit(tx, {
        projectId: input.projectId,
        actor: { id: input.actor.id, label: input.actor.name },
        action: "evidence.upload",
        entityType: input.entityType,
        entityId: input.entityId,
        newValue: {
          evidenceId: row.id,
          documentType: input.documentType,
          filename: input.filename,
          checksum: stored.checksumSha256,
          version,
        },
      });

      return row;
    });
  } catch (error) {
    // The row failed, so the object is unreferenced — remove it rather than leaving
    // an unaccountable file in the bucket.
    await getStorage().deleteObject(stored.key).catch(() => {});
    throw error;
  }
}

export async function listEvidenceFor(entityType: string, entityId: string) {
  return db
    .select()
    .from(evidenceFile)
    .where(
      and(
        eq(evidenceFile.entityType, entityType),
        eq(evidenceFile.entityId, entityId),
        eq(evidenceFile.status, "active"),
      ),
    );
}

export async function getEvidenceUrl(id: string): Promise<string | null> {
  const [row] = await db
    .select({ storageKey: evidenceFile.storageKey })
    .from(evidenceFile)
    .where(eq(evidenceFile.id, id))
    .limit(1);

  if (!row) return null;
  return getStorage().signedUrl(row.storageKey);
}
