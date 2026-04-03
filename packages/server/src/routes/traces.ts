import { Hono } from "hono";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { readJsonl } from "../storage/jsonl.js";
import { getTracesDir } from "../storage/paths.js";

interface TraceMeta {
  _type: string;
  runId: string;
  workflowId: string;
  status: string;
  totalDurationMs: number;
  totalCost: number;
  timestamp: string;
}

interface TraceStep {
  _type: string;
  stepName: string;
  status: string;
  output: string;
  error?: string;
  durationMs: number;
  cost: number;
}

/**
 * Traces route — reads JSONL trace files from data/traces/ directory.
 */
export function createTracesRoutes() {
  return new Hono()

    // GET /api/traces — list all trace entries
    .get("/", async (c) => {
      const tracesDir = getTracesDir();

      let files: string[];
      try {
        const entries = await readdir(tracesDir);
        files = entries.filter((f) => f.endsWith(".jsonl"));
      } catch {
        // Directory doesn't exist yet — return empty
        return c.json([]);
      }

      const traces = [];

      for (const file of files) {
        try {
          const lines = await readJsonl<TraceMeta | TraceStep>(
            join(tracesDir, file),
          );

          const metaLine = lines.find(
            (l) => (l as TraceMeta)._type === "_meta",
          ) as TraceMeta | undefined;
          if (!metaLine) continue;

          const steps = lines
            .filter((l) => (l as TraceStep)._type === "step")
            .map((l) => {
              const s = l as TraceStep;
              return {
                stepName: s.stepName,
                status: s.status,
                output: s.output,
                error: s.error,
                durationMs: s.durationMs,
                cost: s.cost,
              };
            });

          traces.push({
            meta: {
              runId: metaLine.runId,
              workflowId: metaLine.workflowId,
              status: metaLine.status,
              totalDurationMs: metaLine.totalDurationMs,
              totalCost: metaLine.totalCost,
              timestamp: metaLine.timestamp,
            },
            steps,
          });
        } catch {
          // Skip unparseable files
        }
      }

      // Sort newest first
      traces.sort(
        (a, b) =>
          new Date(b.meta.timestamp).getTime() -
          new Date(a.meta.timestamp).getTime(),
      );

      return c.json(traces);
    });
}

export const tracesRoutes = createTracesRoutes();
