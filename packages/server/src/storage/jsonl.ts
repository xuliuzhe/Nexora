import { appendFile, mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { withFileLock } from "./lock";

/**
 * Append a single JSON object as a line to a JSONL file.
 * Uses file locking for concurrency safety.
 * Explicitly uses UTF-8 encoding to prevent Chinese character corruption on Windows.
 */
export async function appendJsonl(filePath: string, data: unknown): Promise<void> {
  await withFileLock(filePath, async () => {
    await mkdir(dirname(filePath), { recursive: true });
    const line = JSON.stringify(data) + "\n";
    await appendFile(filePath, line, "utf-8");
  });
}

/**
 * Read all lines from a JSONL file, returning an array of parsed objects.
 * Returns an empty array if the file does not exist.
 */
export async function readJsonl<T = unknown>(filePath: string): Promise<T[]> {
  if (!existsSync(filePath)) return [];

  const text = await readFile(filePath, "utf-8");
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as T);
}

/**
 * Read the first N lines from a JSONL file.
 * Returns an empty array if the file does not exist.
 */
export async function readJsonlHead<T = unknown>(
  filePath: string,
  n: number
): Promise<T[]> {
  if (!existsSync(filePath)) return [];

  const text = await readFile(filePath, "utf-8");
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(0, n)
    .map((line) => JSON.parse(line) as T);
}
