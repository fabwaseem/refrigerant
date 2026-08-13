import path from "node:path";
import { LocalStorageDriver } from "./local-driver";
import type { StorageDriver } from "./driver";

export * from "./driver";
export { LocalStorageDriver } from "./local-driver";

let cached: StorageDriver | undefined;

/**
 * Resolves the configured driver.
 *
 * `STORAGE_DRIVER=local` keeps evidence on disk behind the S3-shaped contract; setting
 * it to `s3` later requires a new driver file and nothing else.
 */
export function getStorage(): StorageDriver {
  if (cached) return cached;

  const driver = process.env.STORAGE_DRIVER ?? "local";

  if (driver === "local") {
    const root = path.resolve(
      process.cwd(),
      process.env.STORAGE_LOCAL_ROOT ?? "./.storage",
    );
    const secret = process.env.STORAGE_SIGNING_SECRET;
    if (!secret) {
      throw new Error(
        "STORAGE_SIGNING_SECRET is not set — evidence URLs cannot be signed.",
      );
    }
    cached = new LocalStorageDriver(root, secret);
    return cached;
  }

  throw new Error(
    `Unsupported STORAGE_DRIVER "${driver}". Only "local" is implemented; ` +
      `add an S3 driver before switching.`,
  );
}

/** Test seam — lets suites inject a driver without touching the environment. */
export function __setStorageForTests(driver: StorageDriver | undefined) {
  cached = driver;
}
