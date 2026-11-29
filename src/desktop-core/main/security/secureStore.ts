import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

interface SecureStorageCodec {
  encrypt(text: string): Buffer;
  decrypt(ciphertext: Buffer): string;
}

export class FileSecureStore {
  private readonly writes = new Map<string, Promise<unknown>>();

  constructor(
    private readonly root: string,
    private readonly codec: SecureStorageCodec,
    private readonly onDamaged: (name: string) => void,
  ) {}

  async put(name: string, plaintext: Uint8Array): Promise<void> {
    const destination = this.pathFor(name);
    return this.serial(name, async () => {
      await mkdir(dirname(destination), { recursive: true });
      const encrypted = this.codec.encrypt(Buffer.from(plaintext).toString("base64"));
      const envelope = { version: 1, ciphertext: encrypted.toString("base64") };
      const temporary = `${destination}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(envelope), { mode: 0o600, flush: true });
        await rename(temporary, destination);
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
    });
  }

  async get(name: string): Promise<Buffer | null> {
    const destination = this.pathFor(name);
    return this.serial(name, async () => {
      let raw: string;
      try {
        raw = await readFile(destination, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      const ciphertext = envelopeCiphertext(raw);
      if (ciphertext === null) {
        // Leave other keys untouched. A failed platform decryption below keeps the original.
        await rm(destination, { force: true });
        this.onDamaged(name);
        return null;
      }
      return Buffer.from(this.codec.decrypt(Buffer.from(ciphertext, "base64")), "base64");
    });
  }

  async remove(name: string): Promise<void> {
    const destination = this.pathFor(name);
    return this.serial(name, () => rm(destination, { force: true }));
  }

  private async serial<T>(name: string, operation: () => Promise<T>): Promise<T> {
    const current = (this.writes.get(name) ?? Promise.resolve()).catch(() => {}).then(operation);
    this.writes.set(name, current);
    try {
      return await current;
    } finally {
      if (this.writes.get(name) === current) this.writes.delete(name);
    }
  }

  private pathFor(name: string): string {
    if (!/^[a-z0-9_]{1,64}$/.test(name)) throw new Error("Invalid secure storage key");
    return join(this.root, `${name}.json`);
  }
}

function envelopeCiphertext(raw: string): string | null {
  try {
    const envelope = JSON.parse(raw) as { version?: unknown; ciphertext?: unknown } | null;
    return envelope?.version === 1 && typeof envelope.ciphertext === "string" ? envelope.ciphertext : null;
  } catch {
    return null;
  }
}
