import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PutObjectInput, PutObjectResult, StorageDriver } from "./driver";

/**
 * Local filesystem driver.
 *
 * Implements the same contract as the eventual S3/R2 driver, including signed URLs —
 * evidence must not be reachable by guessing a path even in development, or the access
 * model gets designed around the wrong assumptions and has to be retrofitted.
 *
 * Signatures are HMAC-SHA256 over `key:expiry`, verified by the download route.
 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = "local";

  constructor(
    private readonly root: string,
    private readonly signingSecret: string,
  ) {}

  /** Guards against `..` traversal escaping the storage root. */
  private resolve(key: string): string {
    const target = path.resolve(this.root, key);
    const root = path.resolve(this.root);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new Error(`Refusing to access "${key}" outside the storage root`);
    }
    return target;
  }

  async put(input: PutObjectInput): Promise<PutObjectResult> {
    const target = this.resolve(input.key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, input.body);

    return {
      key: input.key,
      size: input.body.byteLength,
      checksumSha256: createHash("sha256").update(input.body).digest("hex"),
    };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async signedUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const signature = this.sign(key, expires);
    const params = new URLSearchParams({ key, expires: String(expires), signature });
    return `/api/evidence/download?${params.toString()}`;
  }

  async deleteObject(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  sign(key: string, expires: number): string {
    return createHmac("sha256", this.signingSecret)
      .update(`${key}:${expires}`)
      .digest("hex");
  }

  /** Constant-time verification — a fast string compare leaks the signature. */
  verify(key: string, expires: number, signature: string): boolean {
    if (!Number.isFinite(expires) || expires * 1000 < Date.now()) return false;

    const expected = Buffer.from(this.sign(key, expires), "utf8");
    const supplied = Buffer.from(signature, "utf8");
    if (expected.length !== supplied.length) return false;

    return timingSafeEqual(expected, supplied);
  }
}
