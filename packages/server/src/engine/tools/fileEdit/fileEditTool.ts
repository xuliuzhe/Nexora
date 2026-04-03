import { z } from "zod";
import { readFile, writeFile } from "node:fs/promises";
import { buildTool } from "../buildTool";

const fileEditInputSchema = z.object({
  filePath: z.string().describe("Absolute path to the file to edit"),
  oldString: z.string().describe("The text to find and replace"),
  newString: z.string().describe("The replacement text"),
  replaceAll: z
    .boolean()
    .optional()
    .describe("Replace all occurrences (default: false, only first match)"),
});

type FileEditInput = z.infer<typeof fileEditInputSchema>;

export const fileEditTool = buildTool<FileEditInput>({
  name: "file_edit",
  description:
    "Edit a file by replacing occurrences of a string. By default replaces only the first match; set replaceAll to true to replace every occurrence.",
  inputSchema: fileEditInputSchema,
  isConcurrencySafe: false,
  isReadOnly: false,
  dangerLevel: "normal",

  async call(input) {
    const { filePath, oldString, newString, replaceAll = false } = input;

    try {
      const content = await readFile(filePath, "utf-8");

      if (!content.includes(oldString)) {
        return {
          success: false,
          output: "",
          error: `oldString not found in ${filePath}`,
        };
      }

      let updated: string;
      let count: number;

      if (replaceAll) {
        // Count occurrences
        count = 0;
        let idx = 0;
        while ((idx = content.indexOf(oldString, idx)) !== -1) {
          count++;
          idx += oldString.length;
        }
        updated = content.split(oldString).join(newString);
      } else {
        count = 1;
        // Replace only the first occurrence
        const idx = content.indexOf(oldString);
        updated =
          content.slice(0, idx) + newString + content.slice(idx + oldString.length);
      }

      await writeFile(filePath, updated, "utf-8");

      return {
        success: true,
        output: `Replaced ${count} occurrence(s) in ${filePath}`,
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
