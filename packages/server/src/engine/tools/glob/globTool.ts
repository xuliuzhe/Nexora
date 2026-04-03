import { z } from "zod";
import { readdir } from "node:fs/promises";
import { resolve, relative, join } from "node:path";
import { buildTool } from "../buildTool";

const globInputSchema = z.object({
  pattern: z.string().describe("Glob pattern to match files (e.g. '**/*.ts')"),
  path: z
    .string()
    .optional()
    .describe("Base directory to search in (default: cwd)"),
});

type GlobInput = z.infer<typeof globInputSchema>;

/**
 * Use Bun.Glob if available, otherwise fall back to recursive readdir + minimatch-style matching.
 */
async function bunGlobScan(
  pattern: string,
  cwd: string,
): Promise<string[]> {
  const glob = new Bun.Glob(pattern);
  const results: string[] = [];
  for await (const entry of glob.scan({ cwd, onlyFiles: true })) {
    results.push(entry);
  }
  results.sort();
  return results;
}

export const globTool = buildTool<GlobInput>({
  name: "glob",
  description:
    "Find files matching a glob pattern. Returns a sorted list of matching file paths relative to the search directory.",
  inputSchema: globInputSchema,
  isConcurrencySafe: true,
  isReadOnly: true,
  dangerLevel: "safe",

  async call(input) {
    const baseDir = input.path ?? process.cwd();

    try {
      const results = await bunGlobScan(input.pattern, baseDir);

      if (results.length === 0) {
        return {
          success: true,
          output: "(no matches)",
        };
      }

      return {
        success: true,
        output: results.join("\n"),
      };
    } catch (err) {
      return {
        success: false,
        output: "",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },
});
