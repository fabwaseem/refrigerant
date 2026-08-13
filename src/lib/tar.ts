import { gzipSync } from "node:zlib";

/**
 * Minimal POSIX ustar writer.
 *
 * A verification package has to be one file a reviewer can download, open on any
 * machine, and keep. `tar.gz` is the smallest format that satisfies that using nothing
 * but `node:zlib` — every desktop OS opens it, and adding an archiving dependency to
 * produce a container format we can write in sixty lines would be the wrong trade.
 *
 * Deliberately not general-purpose: no symlinks, no directories, no sparse files, no
 * pax extensions. It writes regular files with 8-bit-clean contents and refuses paths
 * it cannot represent, rather than silently truncating them.
 */

const BLOCK = 512;

export type TarEntry = {
  /** Path inside the archive. Must fit ustar's name/prefix split. */
  name: string;
  content: Buffer | string;
  /** Defaults to now. Fixed values make byte-identical archives possible. */
  modified?: Date;
};

function octal(value: number, length: number): string {
  /* ustar numeric fields are octal, NUL- or space-terminated, zero-padded. */
  return value.toString(8).padStart(length - 1, "0") + "\0";
}

function header(entry: TarEntry, size: number): Buffer {
  const block = Buffer.alloc(BLOCK);

  let name = entry.name;
  let prefix = "";

  if (Buffer.byteLength(name) > 100) {
    /* ustar splits long paths at a directory boundary into prefix + name. */
    const cut = name.lastIndexOf("/", name.length - 100);
    if (cut <= 0 || Buffer.byteLength(name.slice(cut + 1)) > 100) {
      throw new Error(`Path too long for a ustar archive: ${entry.name}`);
    }
    prefix = name.slice(0, cut);
    name = name.slice(cut + 1);

    if (Buffer.byteLength(prefix) > 155) {
      throw new Error(`Path prefix too long for a ustar archive: ${entry.name}`);
    }
  }

  block.write(name, 0, 100, "utf8");
  block.write(octal(0o644, 8), 100, 8, "ascii"); // mode
  block.write(octal(0, 8), 108, 8, "ascii"); // uid
  block.write(octal(0, 8), 116, 8, "ascii"); // gid
  block.write(octal(size, 12), 124, 12, "ascii");
  block.write(
    octal(Math.floor((entry.modified ?? new Date()).getTime() / 1000), 12),
    136,
    12,
    "ascii",
  );
  /* Checksum is computed with this field filled with spaces, then written back. */
  block.write(" ".repeat(8), 148, 8, "ascii");
  block.write("0", 156, 1, "ascii"); // type: regular file
  block.write("ustar\0", 257, 6, "ascii");
  block.write("00", 263, 2, "ascii");
  if (prefix) block.write(prefix, 345, 155, "utf8");

  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(octal(sum, 7).slice(0, 6) + "\0 ", 148, 8, "ascii");

  return block;
}

function pad(size: number): Buffer {
  const remainder = size % BLOCK;
  return remainder === 0 ? Buffer.alloc(0) : Buffer.alloc(BLOCK - remainder);
}

export function createTar(entries: TarEntry[]): Buffer {
  const parts: Buffer[] = [];

  for (const entry of entries) {
    const content = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, "utf8");

    parts.push(header(entry, content.length), content, pad(content.length));
  }

  /* Two zero blocks terminate the archive; anything less and tar warns. */
  parts.push(Buffer.alloc(BLOCK * 2));

  return Buffer.concat(parts);
}

export function createTarGz(entries: TarEntry[]): Buffer {
  return gzipSync(createTar(entries), { level: 9 });
}

/** RFC 4180 CSV. Quotes everything that could otherwise be misparsed. */
export function toCsv(
  columns: string[],
  rows: Record<string, unknown>[],
): string {
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    const text = value instanceof Date ? value.toISOString() : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const lines = [columns.map(escape).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => escape(row[column])).join(","));
  }

  /* CRLF, because the spec says so and because Excel is the likely reader. */
  return lines.join("\r\n") + "\r\n";
}
