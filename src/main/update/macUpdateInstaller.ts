import { createHash, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import type { UpdateFileInfo, UpdateInfo } from "electron-updater";
import { ADMIN_LAUNCH_SCRIPT, quoteShellArgument } from "../macos/helperClient";

const execute = promisify(execFile);
const APP_NAME = "Levik VPN.app";
const INSTALLER_READY_TIMEOUT_MS = 180_000;

export interface DownloadedMacUpdate {
  archivePath: string;
  version: string;
  sha512: string;
}

export async function verifyDownloadedUpdate(paths: string[], info: UpdateInfo): Promise<DownloadedMacUpdate> {
  if (!isReleaseVersion(info.version)) throw new Error("Некорректная версия обновления");
  const archivePath = paths.find((path) => extname(path).toLowerCase() === ".zip");
  if (!archivePath) throw new Error("Архив обновления не найден");
  const file = info.files.find((item) => updateFileName(item) === basename(archivePath));
  if (!file?.sha512) throw new Error("Manifest обновления не содержит контрольную сумму");
  const expected = Buffer.from(file.sha512, "base64");
  if (expected.length !== 64) throw new Error("Некорректная контрольная сумма обновления");
  const archive = await stat(archivePath);
  if (!archive.isFile() || archive.size <= 0) throw new Error("Архив обновления повреждён");
  if (file.size !== undefined && (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size !== archive.size)) {
    throw new Error("Размер архива обновления не совпадает с manifest");
  }
  const actual = await sha512File(archivePath);
  if (!timingSafeEqual(actual, expected)) throw new Error("Контрольная сумма обновления не совпадает");
  return { archivePath, version: info.version, sha512: file.sha512 };
}

export async function prepareMacUpdate(update: DownloadedMacUpdate): Promise<void> {
  if (process.platform !== "darwin" || !app.isPackaged) throw new Error("Установка обновления доступна только в приложении macOS");
  const expected = Buffer.from(update.sha512, "base64");
  if (expected.length !== 64 || !timingSafeEqual(await sha512File(update.archivePath), expected)) {
    throw new Error("Контрольная сумма обновления не совпадает");
  }
  await validateArchiveEntries(update.archivePath);
}

export async function launchMacUpdateInstaller(update: DownloadedMacUpdate): Promise<void> {
  const executable = app.getPath("exe");
  if (!executable.startsWith("/Applications/") || !executable.includes(".app/Contents/MacOS/")) {
    throw new Error("Переместите Levik VPN в «Программы» и запустите оттуда");
  }
  const helper = join(process.resourcesPath, "native", "levik-helper");
  const argumentsList = [helper, "--install-update", String(process.pid), update.archivePath, update.version, update.sha512]
    .map(quoteShellArgument)
    .join(" ");
  // macOS nohup tries to detach from a console that the privileged AppleScript
  // session does not have. Inherit ignored SIGHUP across exec instead.
  // The helper closes the inherited stdout stream after sending its status.
  // AppleScript can then return while the installer waits for this app to quit.
  const command = `(trap '' HUP; exec ${argumentsList}) 2>/dev/null </dev/null &`;
  let output: string;
  try {
    const { stdout } = await execute("/usr/bin/osascript", ["-e", ADMIN_LAUNCH_SCRIPT, command], {
      timeout: INSTALLER_READY_TIMEOUT_MS, encoding: "utf8", maxBuffer: 64 * 1024,
    });
    output = stdout.replace(/\r\n?/g, "\n").trim();
  } catch {
    throw new Error("Разрешение macOS не получено. Подтвердите установку обновления.");
  }
  if (output === "ready") return;
  if (output.startsWith("error\n")) throw new Error(output.slice("error\n".length).trim());
  throw new Error("Системный установщик обновления не запустился");
}

function updateFileName(file: UpdateFileInfo): string | null {
  try {
    return basename(decodeURIComponent(new URL(file.url, "https://updates.invalid/").pathname));
  } catch {
    return null;
  }
}

async function sha512File(path: string): Promise<Buffer> {
  const hash = createHash("sha512");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest();
}

async function validateArchiveEntries(archivePath: string): Promise<void> {
  const { stdout } = await execute("/usr/bin/unzip", ["-Z1", archivePath], { encoding: "utf8", timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
  const entries = stdout.split("\n").filter(Boolean);
  if (!entries.length || entries.length > 30_000) throw new Error("Некорректное содержимое архива обновления");
  for (const entry of entries) {
    if (!isSafeMacUpdateArchiveEntry(entry)) throw new Error("Архив обновления содержит небезопасный путь");
  }
}

export function isSafeMacUpdateArchiveEntry(entry: string): boolean {
  const parts = entry.split("/");
  return !entry.includes("\0")
    && !entry.startsWith("/")
    && !parts.some((part) => part === "." || part === "..")
    && parts[0] === APP_NAME;
}

function isReleaseVersion(value: string): boolean {
  return /^\d+\.\d+\.\d+$/.test(value);
}
