import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { withFileLock } from "./lock";

/**
 * Append a single JSON object as a line to a JSONL file.
 * Uses file locking for concurrency safety.
 */
export async function appendJsonl(filePath: string, data: unknown): Promise<void> {
  await withFileLock(filePath, async () => {
    // Ensure parent directory exists
    await mkdir(dirname(filePath), { recursive: true });

    const line = JSON.stringify(data) + "\n";
    const file = Bun.file(filePath);

    // If file exists, append; otherwise create
    if (await file.exists()) {
      const existing = await file.text();
      await Bun.write(filePath, existing + line);
    } else {
      await Bun.write(filePath, line);
    }
  });
}

/**
 * Read all lines from a JSONL file, returning an array of parsed objects.
 * Returns an empty array if the file does not exist.
 */
export async function readJsonl<T = unknown>(filePath: string): Promise<T[]> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    return [];
  }

  const text = await file.text();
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
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    return [];
  }

  const text = await file.text();
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(0, n)
    .map((line) => JSON.parse(line) as T);
}
