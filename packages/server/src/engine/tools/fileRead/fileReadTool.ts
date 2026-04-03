import { z } from "zod";
import { readFile, stat } from "node:fs/promises";
import { open } from "node:fs/promises";
import { buildTool } from "../buildTool";

const fileReadInputSchema = z.object({
  filePath: z.string().describe("Absolute path to the file to read"),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("1-based line number to start reading from (default: 1)"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Maximum number of lines to read"),
});

type FileReadInput = z.infer<typeof fileReadInputSchema>;

const BINARY_CHECK_SIZE = 8192;

async function isBinaryFile(filePath: string): Promise<boolean> {
  const handle = await open(filePath, "r");
  try {
    const buf = Buffer.alloc(BINARY_CHECK_SIZE);
    const { bytesRead } = await handle.read(buf, 0, BINARY_CHECK_SIZE, 0);
    for (let i = 0; i < bytesRead; i++) {
      if (buf[i] === 0) return true;
    }
    return false;
  } finally {
    await handle.close();
  }
}

function formatLines(lines: string[], startLine: number): string {
  const maxLineNo = startLine + lines.length - 1;
  const width = String(maxLineNo).length;
  return lines
    .map((line, i) => {
      const lineNo = String(startLine + i).padStart(width, " ");
      return `${lineNo}| ${line}`;
    })
    .join("\n");
}

export const fileReadTool = buildTool<FileReadInput>({
  name: "file_read",
  description:
    "Read file contents with line numbers. Supports line offset and limit. Detects binary files.",
  inputSchema: fileReadInputSchema,
  isConcurrencySafe: true,
  isReadOnly: true,
  dangerLevel: "safe",

  async call(input) {
    const { filePath, offset, limit } = input;

    try {
      // Check file exists
      await stat(filePath);
    } catch {
      return {
        success: false,
        output: "",
        error: `File not found: ${filePath}`,
      };
    }

    try {
      // Check binary
      if (await isBinaryFile(filePath)) {
        return {
          success: true,
          output: "[Binary file]",
        };
      }

      const raw = await readFile(filePath, "utf-8");
      let lines = raw.split("\n");

      // If the file ends with a newline, the last split element is empty;
      // keep it to preserve accurate line numbering but trim it from display
      if (lines.length > 0 && lines[lines.length - 1] === "") {
        lines = lines.slice(0, -1);
      }

      const startIndex = offset ? offset - 1 : 0;
      const sliced = limit ? lines.slice(startIndex, startIndex + limit) : lines.slice(startIndex);
      const startLine = startIndex + 1;

      if (sliced.length === 0) {
        return {
          success: true,
          output: "(empty or beyond end of file)",
        };
      }

      return {
        success: true,
        output: formatLines(sliced, startLine),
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
