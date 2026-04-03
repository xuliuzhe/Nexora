import { z } from "zod";
import { buildTool } from "../buildTool";

const bashInputSchema = z.object({
  command: z.string().describe("The bash command to execute"),
  timeout: z
    .number()
    .optional()
    .describe("Timeout in milliseconds (default: 30000)"),
  cwd: z
    .string()
    .optional()
    .describe("Working directory for the command"),
});

type BashInput = z.infer<typeof bashInputSchema>;

const DEFAULT_TIMEOUT = 30_000;

export const bashTool = buildTool<BashInput>({
  name: "bash",
  description:
    "Execute a bash command and return its stdout/stderr output. Use for running shell commands, scripts, and system operations.",
  inputSchema: bashInputSchema,
  isConcurrencySafe: false,
  isReadOnly: false,
  dangerLevel: "dangerous",
  async call(input) {
    const timeout = input.timeout ?? DEFAULT_TIMEOUT;

    try {
      const proc = Bun.spawn(["bash", "-c", input.command], {
        cwd: input.cwd,
        stdout: "pipe",
        stderr: "pipe",
      });

      // Use Promise.race for reliable timeout
      const timeoutError = Symbol("timeout");
      const timeoutPromise = new Promise<typeof timeoutError>((resolve) =>
        setTimeout(() => resolve(timeoutError), timeout),
      );

      const processPromise = (async () => {
        const [stdout, stderr, exitCode] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited,
        ]);
        return { stdout, stderr, exitCode };
      })();

      const raceResult = await Promise.race([processPromise, timeoutPromise]);

      if (raceResult === timeoutError) {
        proc.kill();
        return {
          success: false,
          output: "",
          error: `Command timeout after ${timeout}ms`,
        };
      }

      const { stdout, stderr, exitCode } = raceResult;
      const combinedOutput = [stdout, stderr].filter(Boolean).join("\n");

      if (exitCode !== 0) {
        return {
          success: false,
          output: combinedOutput,
          error: `Command exited with code ${exitCode}`,
        };
      }

      return {
        success: true,
        output: combinedOutput,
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
