import { createHash } from "node:crypto";
import type { Hash } from "node:crypto";
import { constants } from "node:fs";
import type { BigIntStats } from "node:fs";
import { link, lstat, open, stat, statfs, unlink } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { numberedName, partialName, safeFileName } from "./fileNames";
import { MAX_CHUNK } from "./protocol";
import type { FailReason, ManifestFile } from "./protocol";

/** Files on both ends of a transfer, docs/levik-drop.md "Records" and "Saving". */

export class TransferFailure extends Error {
  constructor(readonly reason: FailReason, message: string = reason) {
    super(message);
  }
}

function code(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
}

function storageFailure(error: unknown): TransferFailure {
  const errno = code(error);
  return new TransferFailure(errno === "ENOSPC" || errno === "EDQUOT" ? "storage_full" : "storage_error", errno || "storage");
}

// Sender ---------------------------------------------------------------------------------

export interface SourceFile {
  path: string;
  name: string;
  size: number;
  mtimeMs: number;
}

/** Regular files only, as the user picked them. */
export async function describeSources(paths: readonly string[]): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for (const path of paths) {
    let info;
    try {
      info = await stat(path);
    } catch {
      throw new Error(`Не удалось открыть «${basename(path)}»`);
    }
    if (!info.isFile()) throw new Error(`«${basename(path)}» — это не файл. Папки пока не передаются.`);
    files.push({ path, name: basename(path), size: info.size, mtimeMs: Math.trunc(info.mtimeMs) });
  }
  return files;
}

async function openSource(file: SourceFile): Promise<FileHandle> {
  let info;
  try {
    info = await stat(file.path);
  } catch {
    throw new TransferFailure("source_unreadable");
  }
  if (!info.isFile() || info.size !== file.size || Math.trunc(info.mtimeMs) !== file.mtimeMs) throw new TransferFailure("source_changed");
  try {
    return await open(file.path, "r");
  } catch {
    throw new TransferFailure("source_unreadable");
  }
}

/**
 * Reads the file from its start: the first `offset` bytes only go into `hash`
 * and must match `prefix`; the rest comes out in chunks (and into `hash`).
 * Sequential reading, as the Android app does for content:// sources.
 */
export async function* readSource(file: SourceFile, offset: number, prefix: string | null, hash: Hash): AsyncGenerator<Buffer> {
  if (offset > file.size || (offset > 0 && offset < file.size && prefix === null)) throw new TransferFailure("protocol");
  const handle = await openSource(file);
  try {
    let position = 0;
    const read = async (length: number): Promise<Buffer> => {
      const buffer = Buffer.allocUnsafe(length);
      let filled = 0;
      while (filled < length) {
        let bytesRead: number;
        try {
          ({ bytesRead } = await handle.read(buffer, filled, length - filled, position + filled));
        } catch {
          throw new TransferFailure("source_unreadable");
        }
        if (bytesRead === 0) throw new TransferFailure("source_changed");
        filled += bytesRead;
      }
      position += length;
      hash.update(buffer);
      return buffer;
    };
    while (position < offset) await read(Math.min(MAX_CHUNK, offset - position));
    if (offset > 0 && offset < file.size && hash.copy().digest("hex") !== prefix) throw new TransferFailure("source_changed");
    while (position < file.size) yield await read(Math.min(MAX_CHUNK, file.size - position));
    // The file grew or changed while it was read.
    const after = await handle.stat();
    if (after.size !== file.size || Math.trunc(after.mtimeMs) !== file.mtimeMs) throw new TransferFailure("source_changed");
  } finally {
    await handle.close().catch(() => {});
  }
}

// Receiver -------------------------------------------------------------------------------

export interface TargetFile {
  /** Safe name the file gets (before " (1)" numbering). */
  name: string;
  size: number;
  partial: string;
  /** Device, inode and creation time of the reserved partial file. */
  identity?: string;
  /** Where the finished file lies; null until it is in place. */
  final: string | null;
}

export type MarkDownloaded = (path: string) => Promise<void>;

function partialIdentity(info: BigIntStats): string {
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

function checkedPartial(info: BigIntStats, identity?: string): string {
  const current = partialIdentity(info);
  const ownUid = process.getuid?.();
  if (!info.isFile() || info.nlink !== 1n || (ownUid !== undefined && info.uid !== BigInt(ownUid)) ||
    (identity !== undefined && current !== identity)) {
    throw new TransferFailure("storage_error", "Invalid partial file");
  }
  return current;
}

async function openPartial(target: TargetFile, create = false): Promise<FileHandle> {
  let identity: string;
  try {
    identity = checkedPartial(await lstat(target.partial, { bigint: true }), target.identity);
  } catch (error) {
    if (!create || code(error) !== "ENOENT") throw error;
    // Missing partial data can restart at byte zero. Reserve a new inode
    // exclusively so a concurrent path cannot acquire write authority.
    const handle = await open(target.partial, "wx+", 0o644);
    try {
      target.identity = checkedPartial(await handle.stat({ bigint: true }));
      return handle;
    } catch (error) {
      await handle.close().catch(() => {});
      throw error;
    }
  }
  // Some platforms do not expose O_NOFOLLOW. The descriptor identity check
  // is required on every platform and precedes all writes and truncation.
  const handle = await open(target.partial, constants.O_RDWR | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    target.identity = checkedPartial(await handle.stat({ bigint: true }), identity);
    return handle;
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
}

/** Atomically reserve partial files, including across simultaneous local transfers. */
export async function planTargets(folder: string, manifest: readonly ManifestFile[]): Promise<TargetFile[]> {
  const targets: TargetFile[] = [];
  try {
    for (const file of manifest) {
      const name = safeFileName(file.name);
      for (let attempt = 0; ; attempt++) {
        const partial = join(folder, partialName(numberedName(name, attempt)));
        try {
          const handle = await open(partial, "wx", 0o644);
          try {
            const identity = checkedPartial(await handle.stat({ bigint: true }));
            targets.push({ name, size: file.size, partial, identity, final: null });
          } finally {
            await handle.close();
          }
          break;
        } catch (error) {
          if (code(error) === "EEXIST") continue;
          throw storageFailure(error);
        }
      }
    }
    return targets;
  } catch (error) {
    await removePartials(targets);
    throw error;
  }
}

export async function freeBytes(folder: string): Promise<number | null> {
  try {
    const info = await statfs(folder);
    return Number(info.bavail) * Number(info.bsize);
  } catch {
    return null;
  }
}

interface Writing {
  index: number;
  handle: FileHandle;
  written: number;
  hash: Hash;
}

/** The receiving side's files: partial files, offsets for `accept`, finishing. */
export class TargetFiles {
  private writing: Writing | null = null;
  /** Hashes of partial files as of `offsets()`, so writing continues them. */
  private readonly hashes = new Map<number, { length: number; hash: Hash }>();

  constructor(readonly folder: string, readonly targets: TargetFile[], private readonly mark: MarkDownloaded) {}

  /**
   * offsets/prefix for `accept`: what is kept of each file. A partial file that
   * already has every byte is cut by one, so the sender's `end` still checks it.
   */
  async offsets(): Promise<{ offsets: number[]; prefix: Array<string | null> }> {
    await this.closeWriting();
    const offsets: number[] = [];
    const prefix: Array<string | null> = [];
    for (const [index, target] of this.targets.entries()) {
      if (target.final) {
        offsets.push(target.size);
        prefix.push(null);
        continue;
      }
      const hash = createHash("sha256");
      let keep = 0;
      try {
        const handle = await openPartial(target, true);
        try {
          const length = (await handle.stat()).size;
          keep = Math.min(length, Math.max(0, target.size - 1));
          if (length !== keep) await handle.truncate(keep);
          const buffer = Buffer.allocUnsafe(Math.min(keep, MAX_CHUNK));
          let position = 0;
          while (position < keep) {
            const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, keep - position), position);
            if (bytesRead === 0) throw new Error("short read");
            hash.update(buffer.subarray(0, bytesRead));
            position += bytesRead;
          }
        } finally {
          await handle.close();
        }
      } catch (error) {
        throw storageFailure(error);
      }
      offsets.push(keep);
      prefix.push(keep > 0 ? hash.copy().digest("hex") : null);
      this.hashes.set(index, { length: keep, hash });
    }
    return { offsets, prefix };
  }

  /** Bytes of the transfer already in place or written. */
  doneBytes(offsets: readonly number[]): number {
    return offsets.reduce((sum, offset) => sum + offset, 0);
  }

  /** Writes the next bytes of `index`; anything but the next offset is a protocol error. */
  async write(index: number, offset: number, bytes: Buffer): Promise<number> {
    const target = this.targets[index];
    if (!target || target.final) throw new TransferFailure("protocol");
    let writing = this.writing;
    if (!writing || writing.index !== index) {
      await this.closeWriting();
      const known = this.hashes.get(index) ?? { length: 0, hash: createHash("sha256") };
      if (known.length !== offset) throw new TransferFailure("protocol");
      let handle: FileHandle;
      try {
        handle = await this.openForWriting(target, offset);
      } catch (error) {
        throw storageFailure(error);
      }
      writing = { index, handle, written: known.length, hash: known.hash };
      this.hashes.delete(index);
      this.writing = writing;
    }
    if (offset !== writing.written || offset + bytes.length > target.size) throw new TransferFailure("protocol");
    try {
      await writing.handle.write(bytes, 0, bytes.length, offset);
    } catch (error) {
      throw storageFailure(error);
    }
    writing.hash.update(bytes);
    writing.written += bytes.length;
    return writing.written;
  }

  /** `end`: the hash of the whole file must match; then it moves to its final name. */
  async finish(index: number, sha256: string): Promise<string> {
    const target = this.targets[index];
    if (!target || target.final) throw new TransferFailure("protocol");
    let writing = this.writing;
    if (!writing || writing.index !== index) {
      // Empty file, or nothing new since the last session.
      await this.closeWriting();
      const known = this.hashes.get(index) ?? { length: 0, hash: createHash("sha256") };
      let handle: FileHandle;
      try {
        handle = await this.openForWriting(target, known.length);
      } catch (error) {
        throw storageFailure(error);
      }
      writing = { index, handle, written: known.length, hash: known.hash };
      this.hashes.delete(index);
    }
    this.writing = null;
    let final: string;
    try {
      if (writing.written !== target.size) throw new TransferFailure("protocol");
      if (writing.hash.digest("hex") !== sha256) throw new TransferFailure("integrity");
      try {
        await writing.handle.datasync();
      } catch (error) {
        throw storageFailure(error);
      }
      final = await this.place(target, writing.handle);
    } catch (error) {
      if (error instanceof TransferFailure && error.reason === "integrity") await removePartials([target]);
      throw error;
    } finally {
      await writing.handle.close().catch(() => {});
    }
    target.final = final;
    await this.mark(final).catch(() => {});
    return final;
  }

  private async openForWriting(target: TargetFile, offset: number): Promise<FileHandle> {
    const handle = await openPartial(target, offset === 0);
    try {
      if (offset === 0) await handle.truncate(0);
      else if ((await handle.stat()).size !== offset) throw new TransferFailure("storage_error", "Invalid partial size");
      return handle;
    } catch (error) {
      await handle.close().catch(() => {});
      throw error;
    }
  }

  /** Never overwrites: use an exclusive descriptor copy without hard links. */
  private async place(target: TargetFile, handle: FileHandle): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const candidate = join(this.folder, numberedName(target.name, attempt));
      try {
        checkedPartial(await lstat(target.partial, { bigint: true }), target.identity);
        await link(target.partial, candidate);
      } catch (error) {
        if (code(error) === "EEXIST") continue;
        if (error instanceof TransferFailure) throw error;
        try {
          const output = await open(candidate, "wx", 0o644);
          try {
            await pipeline(handle.createReadStream({ start: 0, autoClose: false }), output.createWriteStream({ autoClose: false }));
          } catch (copyError) {
            await unlink(candidate).catch(() => {});
            throw copyError;
          } finally {
            await output.close().catch(() => {});
          }
          await removePartials([target]);
          return candidate;
        } catch (copyError) {
          if (code(copyError) === "EEXIST") continue;
          throw storageFailure(copyError);
        }
      }
      const linked = await lstat(candidate, { bigint: true });
      if (!linked.isFile() || partialIdentity(linked) !== target.identity) {
        await unlink(candidate).catch(() => {});
        throw new TransferFailure("storage_error", "Invalid final file");
      }
      // The verified final link makes nlink 2 until the partial name is removed.
      await removePartials([target]);
      return candidate;
    }
  }

  async closeWriting(): Promise<void> {
    const writing = this.writing;
    this.writing = null;
    if (!writing) return;
    this.hashes.set(writing.index, { length: writing.written, hash: writing.hash });
    await writing.handle.close().catch(() => {});
  }

  /** Cancel, failure or expiry: partial files go, finished files stay. */
  async discardPartials(): Promise<void> {
    await this.closeWriting();
    await removePartials(this.targets);
  }
}

export async function removePartials(targets: readonly TargetFile[]): Promise<void> {
  for (const target of targets) {
    if (target.final) continue;
    try {
      const info = await lstat(target.partial, { bigint: true });
      if (target.identity === undefined) checkedPartial(info);
      else if (!info.isFile() || partialIdentity(info) !== target.identity) continue;
      await unlink(target.partial);
    } catch { /* The reserved partial file may have already been removed. */ }
  }
}
