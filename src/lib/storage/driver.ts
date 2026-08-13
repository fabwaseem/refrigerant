/**
 * Object storage contract.
 *
 * Deliberately shaped like S3 (key/put/get/signed URL) so that moving from the local
 * filesystem to R2 or S3 is a driver swap and a config change — no application code
 * changes. Plan §17.4 forbids storing binaries in Postgres and requires signed URLs for
 * private evidence.
 */

export type PutObjectInput = {
  key: string;
  body: Buffer;
  contentType: string;
};

export type PutObjectResult = {
  key: string;
  size: number;
  /** SHA-256 of the bytes actually written (REQ-72). */
  checksumSha256: string;
};

export type StorageDriver = {
  readonly name: string;
  put(input: PutObjectInput): Promise<PutObjectResult>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Time-limited URL. Evidence is never served from a guessable path. */
  signedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  /**
   * Removes an object. Used only for cleaning up a failed upload — evidence rows are
   * superseded, never deleted (REQ-73).
   */
  deleteObject(key: string): Promise<void>;
};

/**
 * Evidence keys are content-addressed by project and entity so that a listing of the
 * bucket is itself navigable, and so a stray object can be traced back to its record.
 */
export function buildStorageKey(params: {
  projectId: string;
  entityType: string;
  entityId: string;
  documentType: string;
  filename: string;
}): string {
  const safeName = params.filename
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(-120);

  const stamp = Date.now().toString(36);

  return [
    "projects",
    params.projectId,
    params.entityType,
    params.entityId,
    `${params.documentType}-${stamp}-${safeName}`,
  ].join("/");
}
