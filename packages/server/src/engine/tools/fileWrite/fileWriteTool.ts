import { z } from "zod";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { buildTool } from "../buildTool";

const fileWriteInputSchema = z.object({
  filePath: z.string().describe("Absolute path to the file to write"),
  content: z.string().describe("The content to write to the file"),
});

type FileWriteInput = z.infer<typeof fileWriteInputSchema>;

export const fileWriteTool = buildTool<FileWriteInput>({
  name: "file_write",
  description:
    "Write content to a file, creating parent directories if they don't exist. Overwrites the file if it already exists.",
  inputSchema: fileWriteInputSchema,
  isConcurrencySafe: false,
  isReadOnly: false,
  dangerLevel: "normal",

  async call(input) {
    const { filePath, content } = input;

    try {
      // Ensure parent directory exists
      await mkdir(dirname(filePath), { recursive: true });

      await writeFile(filePath, content, "utf-8");

      const lineCount = content.split("\n").length;
      return {
        success: true,
        output: `File written: ${filePath} (${lineCount} lines)`,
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
