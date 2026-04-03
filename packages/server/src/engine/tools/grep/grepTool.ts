import { z } from "zod";
import { buildTool } from "../buildTool";

const grepInputSchema = z.object({
  pattern: z.string().describe("Regex pattern to search for"),
  path: z
    .string()
    .optional()
    .describe("Directory or file to search in (default: cwd)"),
  glob: z
    .string()
    .optional()
    .describe("Glob pattern to filter files (e.g. '*.ts')"),
  maxResults: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Maximum number of matching lines to return (default: 50)"),
});

type GrepInput = z.infer<typeof grepInputSchema>;

const DEFAULT_MAX_RESULTS = 50;

async function isCommandAvailable(cmd: string): Promise<boolean> {
  try {
    const proc = Bun.spawn(["which", cmd], {
      stdout: "pipe",
      stderr: "pipe",
    });
    await proc.exited;
    return proc.exitCode === 0;
  } catch {
    return false;
  }
}

function buildRgArgs(input: GrepInput, maxResults: number): string[] {
  const args = ["rg", "--line-number", "--no-heading", "--color=never"];
  args.push("--max-count", String(maxResults));
  if (input.glob) {
    args.push("--glob", input.glob);
  }
  args.push(input.pattern);
  args.push(input.path ?? ".");
  return args;
}

function buildGrepArgs(input: GrepInput, maxResults: number): string[] {
  const args = ["grep", "-rn", "--color=never"];
  args.push("-m", String(maxResults));
  if (input.glob) {
    args.push("--include", input.glob);
  }
  args.push(input.pattern);
  args.push(input.path ?? ".");
  return args;
}

export const grepTool = buildTool<GrepInput>({
  name: "grep",
  description:
    "Search file contents using ripgrep (rg). Falls back to grep -rn if rg is unavailable. Returns matching lines with file paths and line numbers.",
  inputSchema: grepInputSchema,
  isConcurrencySafe: true,
  isReadOnly: true,
  dangerLevel: "safe",

  async call(input) {
    const maxResults = input.maxResults ?? DEFAULT_MAX_RESULTS;

    try {
      const useRg = await isCommandAvailable("rg");
      const args = useRg
        ? buildRgArgs(input, maxResults)
        : buildGrepArgs(input, maxResults);

      const proc = Bun.spawn(args, {
        cwd: input.path && input.path.startsWith("/") ? undefined : undefined,
        stdout: "pipe",
        stderr: "pipe",
      });

      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);

      // rg/grep exit code 1 means "no matches" — not an error
      if (exitCode === 1 && !stderr.trim()) {
        return {
          success: true,
          output: "(no matches)",
        };
      }

      // exit code > 1 means actual error
      if (exitCode > 1) {
        return {
          success: false,
          output: stdout,
          error: stderr || `Search exited with code ${exitCode}`,
        };
      }

      const trimmed = stdout.trim();
      if (!trimmed) {
        return {
          success: true,
          output: "(no matches)",
        };
      }

      return {
        success: true,
        output: trimmed,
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
