import { z } from "zod";
import { buildTool } from "../buildTool";

const webFetchInputSchema = z.object({
  url: z.string().url().describe("The URL to fetch content from"),
  prompt: z
    .string()
    .optional()
    .describe(
      "Optional prompt describing what information to extract from the page",
    ),
});

type WebFetchInput = z.infer<typeof webFetchInputSchema>;

/**
 * Strip <script> and <style> tags along with their content,
 * remove remaining HTML tags, collapse whitespace, and trim.
 */
function stripHtml(html: string): string {
  // Remove script and style blocks
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style[\s\S]*?<\/style>/gi, "");

  // Remove all remaining HTML tags
  text = text.replace(/<[^>]+>/g, " ");

  // Collapse whitespace
  text = text.replace(/\s+/g, " ").trim();

  return text;
}

export const webFetchTool = buildTool<WebFetchInput>({
  name: "web_fetch",
  description:
    "Fetch content from a URL and return it as text. HTML pages are cleaned (script/style tags removed). Supports an optional prompt to describe what information to extract.",
  inputSchema: webFetchInputSchema,
  isConcurrencySafe: true,
  isReadOnly: true,
  dangerLevel: "safe",

  async call(input) {
    const { url, prompt } = input;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);

      let response: Response;
      try {
        response = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "Nexora/1.0",
            Accept: "text/html, application/json, text/plain, */*",
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        return {
          success: false,
          output: "",
          error: `HTTP ${response.status} ${response.statusText}`,
        };
      }

      const contentType = response.headers.get("content-type") ?? "";
      const body = await response.text();

      let text: string;
      if (contentType.includes("text/html")) {
        text = stripHtml(body);
      } else {
        text = body;
      }

      // Truncate very long pages to avoid blowing up context
      const MAX_LENGTH = 100_000;
      if (text.length > MAX_LENGTH) {
        text = text.slice(0, MAX_LENGTH) + "\n\n[...truncated]";
      }

      let output: string;
      if (prompt) {
        output = `Prompt: ${prompt}\n\nContent from ${url}:\n${text}`;
      } else {
        output = `Content from ${url}:\n${text}`;
      }

      return { success: true, output };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Distinguish abort (timeout) from other errors
      if (message.includes("abort")) {
        return {
          success: false,
          output: "",
          error: `Request timed out after 30 seconds: ${url}`,
        };
      }
      return {
        success: false,
        output: "",
        error: message,
      };
    }
  },
});
