import { existsSync } from "node:fs";
import { mkdir, writeFile, unlink, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

const STALE_MS = 10_000; // 10 seconds
const MAX_RETRIES = 50;
const RETRY_DELAY_BASE_MS = 5;

function lockPath(filePath: string): string {
  return filePath + ".lock";
}

/**
 * Acquire a file lock. Creates a .lock file atomically.
 * If the lock file is stale (older than STALE_MS), it will be removed and retried.
 */
async function acquireLock(filePath: string): Promise<void> {
  const lock = lockPath(filePath);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      // Ensure parent directory exists
      await mkdir(dirname(lock), { recursive: true });

      // Try to create lock file exclusively
      // Use writeFile with 'wx' flag for atomic create-or-fail
      await writeFile(lock, String(process.pid), { flag: "wx" });
      return; // Lock acquired
    } catch (err: any) {
      if (err.code === "EEXIST") {
        // Lock file exists — check if stale
        try {
          const lockStat = await stat(lock);
          const age = Date.now() - lockStat.mtimeMs;
          if (age > STALE_MS) {
            // Stale lock, remove it
            try {
              await unlink(lock);
            } catch {
              // Another process may have already removed it
            }
            continue; // Retry immediately
          }
        } catch {
          // Lock file disappeared between EEXIST and stat — retry
          continue;
        }

        // Lock is held and not stale — wait and retry with jitter
        if (attempt < MAX_RETRIES - 1) {
          const jitter = Math.random() * RETRY_DELAY_BASE_MS;
          await Bun.sleep(RETRY_DELAY_BASE_MS + jitter);
        }
      } else {
        throw err;
      }
    }
  }

  throw new Error(`Failed to acquire lock for ${filePath} after ${MAX_RETRIES} retries`);
}

/**
 * Release a file lock by removing the .lock file.
 */
async function releaseLock(filePath: string): Promise<void> {
  try {
    await unlink(lockPath(filePath));
  } catch {
    // Lock file may have been removed externally; ignore
  }
}

/**
 * Execute a function while holding a file lock.
 * The lock is automatically released after the function completes (or throws).
 */
export async function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>
): Promise<T> {
  await acquireLock(filePath);
  try {
    return await fn();
  } finally {
    await releaseLock(filePath);
  }
}
