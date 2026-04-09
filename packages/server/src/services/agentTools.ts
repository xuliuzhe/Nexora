import Anthropic from "@anthropic-ai/sdk";
import { readFile, writeFile, readdir, mkdir, stat } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { exec } from "node:child_process";
import { SKILL_TOOLS, executeSkillTool } from "../skills/tools.js";
import { MEMORY_TOOLS, executeMemoryTool, type MemoryStore } from "../memory/index.js";
import {
  DELEGATE_TOOLS,
  executeDelegateTask,
  validateDelegateInput,
  type DelegateContext,
} from "../planning/index.js";

// ---------------------------------------------------------------------------
// Path sandbox utilities
// ---------------------------------------------------------------------------

/**
 * Check if a path is within the project directory (sandbox).
 * Returns true if no projectDir is set (no restriction) or path is within projectDir.
 */
function isPathInProject(filePath: string, projectDir: string | undefined): boolean {
  if (!projectDir) return true; // No restriction if projectDir not set
  const resolved = resolve(filePath);
  const project = resolve(projectDir);
  return resolved === project || resolved.startsWith(project + sep);
}

/**
 * Validate path is within sandbox, throw if not.
 */
function assertPathInProject(filePath: string, projectDir: string | undefined): void {
  if (!isPathInProject(filePath, projectDir)) {
    throw new Error(
      `Access denied: path "${filePath}" is outside project directory "${projectDir}"`
    );
  }
}

// ---------------------------------------------------------------------------
// Tool definitions (Anthropic tool_use format)
// ---------------------------------------------------------------------------

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "read_file",
    description: "Read the contents of a file at the given path.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Absolute path to the file" },
      },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    description:
      "Write content to a file. Creates parent directories if needed.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Absolute path to the file" },
        content: { type: "string", description: "Content to write" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "list_directory",
    description: "List files and directories at the given path.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Absolute path to the directory" },
      },
      required: ["path"],
    },
  },
  {
    name: "run_command",
    description: "Execute a shell command and return its output (30s timeout).",
    input_schema: {
      type: "object" as const,
      properties: {
        command: { type: "string", description: "Shell command to execute" },
      },
      required: ["command"],
    },
  },
  // Skills tools
  ...SKILL_TOOLS,
  // Memory tools
  ...MEMORY_TOOLS,
  // Delegate tools
  ...DELEGATE_TOOLS,
];

// ---------------------------------------------------------------------------
// Tool execution
// ---------------------------------------------------------------------------

const MAX_RESULT_LENGTH = 8000;

function truncate(text: string): string {
  if (text.length <= MAX_RESULT_LENGTH) return text;
  return `${text.slice(0, MAX_RESULT_LENGTH)}\n... (truncated, ${text.length} chars total)`;
}

async function execReadFile(path: string): Promise<string> {
  const content = await readFile(resolve(path), "utf-8");
  return truncate(content);
}

async function execWriteFile(path: string, content: string): Promise<string> {
  const resolved = resolve(path);
  await mkdir(dirname(resolved), { recursive: true });
  await writeFile(resolved, content, "utf-8");
  return `Written ${content.length} chars to ${resolved}`;
}

async function execListDirectory(path: string): Promise<string> {
  const resolved = resolve(path);
  const entries = await readdir(resolved);
  const lines: string[] = [];
  for (const entry of entries) {
    const s = await stat(resolve(resolved, entry)).catch(() => null);
    const suffix = s?.isDirectory() ? "/" : "";
    lines.push(`${entry}${suffix}`);
  }
  return truncate(lines.join("\n"));
}

function execRunCommand(command: string, cwd?: string): Promise<string> {
  return new Promise((res) => {
    exec(command, { timeout: 30_000, cwd }, (error, stdout, stderr) => {
      if (error) {
        res(truncate(`ERROR: ${error.message}\n${stderr}\n${stdout}`));
      } else {
        res(truncate(`${stdout}${stderr ? `\nSTDERR: ${stderr}` : ""}`));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Tool Context for tools that need runtime state
// ---------------------------------------------------------------------------

export interface ToolContext {
  memoryStore?: MemoryStore;
  delegateContext?: DelegateContext;
  projectDir?: string; // Sandbox: restrict file operations to this directory
}

export async function executeTool(
  name: string,
  input: Record<string, unknown>,
  ctx?: ToolContext,
): Promise<string> {
  // Skills tools
  if (name === "skills_list" || name === "skill_view" || name === "skill_manage") {
    return executeSkillTool(name, input);
  }

  // Memory tool
  if (name === "memory") {
    return executeMemoryTool(input, ctx?.memoryStore ?? null);
  }

  // Delegate tool
  if (name === "delegate_task") {
    if (!ctx?.delegateContext) {
      return JSON.stringify({
        success: false,
        error: "Delegate context not available",
      });
    }
    try {
      const validated = validateDelegateInput(input);
      const result = await executeDelegateTask(validated, ctx.delegateContext);
      return JSON.stringify(result, null, 2);
    } catch (err) {
      return JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  switch (name) {
    case "read_file": {
      const path = input.path as string;
      assertPathInProject(path, ctx?.projectDir);
      return execReadFile(path);
    }
    case "write_file": {
      const path = input.path as string;
      assertPathInProject(path, ctx?.projectDir);
      return execWriteFile(path, input.content as string);
    }
    case "list_directory": {
      const path = input.path as string;
      assertPathInProject(path, ctx?.projectDir);
      return execListDirectory(path);
    }
    case "run_command":
      // If projectDir is set, run command in that directory
      return execRunCommand(input.command as string, ctx?.projectDir);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// Tool loop
// ---------------------------------------------------------------------------

interface RunWithToolsParams {
  client: Anthropic;
  model: string;
  system: string;
  messages: Anthropic.MessageParam[];
  maxRounds?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export async function runWithTools(
  params: RunWithToolsParams,
): Promise<string> {
  const { client, model, system, maxRounds = 50, maxTokens = 4096, timeoutMs = 120_000 } = params;
  const messages = [...params.messages];
  let finalText = "";
  const textParts: string[] = []; // accumulate text across continuation rounds
  const deadline = Date.now() + timeoutMs;

  for (let round = 0; round < maxRounds; round++) {
    if (Date.now() > deadline) {
      console.log("[agent-tools] timeout reached, stopping tool loop");
      break;
    }

    const response = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      messages,
      tools: AGENT_TOOLS,
    });

    // Extract text from this response
    const roundText = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    // If no tool use, this is the final answer — unless truncated by max_tokens
    if (response.stop_reason !== "tool_use") {
      if (response.stop_reason === "max_tokens") {
        // Output was truncated. Strip any incomplete tool_use blocks —
        // they lack tool_results and would cause a 400 on the next call.
        const textOnly = response.content.filter(
          (b): b is Anthropic.TextBlock => b.type === "text",
        );
        console.log(`[agent-tools] Round ${round + 1}: max_tokens hit, requesting continuation`);
        if (roundText) textParts.push(roundText);
        if (textOnly.length > 0) {
          messages.push({ role: "assistant", content: textOnly });
        }
        messages.push({ role: "user", content: "你的回复被截断了，请用工具继续完成任务。" });
        continue;
      }
      if (roundText) textParts.push(roundText);
      finalText = textParts.join("\n");
      break;
    }

    // Extract tool_use blocks
    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );

    // Build tool results
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const toolUse of toolUseBlocks) {
      console.log(`[agent-tools] Round ${round + 1}: ${toolUse.name}`);
      try {
        const output = await executeTool(
          toolUse.name,
          toolUse.input as Record<string, unknown>,
        );
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: output,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error(`[agent-tools] Tool ${toolUse.name} error:`, errMsg);
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: errMsg,
          is_error: true,
        });
      }
    }

    // Append assistant response + tool results to conversation
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: toolResults });
  }

  // If maxRounds exhausted without a final text response,
  // make one last call without tools to force a summary
  if (!finalText) {
    // Include any accumulated text from continuation rounds
    if (textParts.length > 0) {
      finalText = textParts.join("\n");
    } else {
      console.log("[agent-tools] maxRounds exhausted, forcing final summary");
      messages.push({
        role: "user",
        content: "工具调用轮次已用完，请总结你目前完成的工作和结果。",
      });
      const finalResponse = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages,
      });
      finalText = finalResponse.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
    }
  }

  return finalText;
}
