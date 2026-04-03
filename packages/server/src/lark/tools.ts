import { z } from "zod";
import { buildTool } from "../engine/tools/buildTool.js";
import type { Tool } from "../engine/tools/types.js";

// ---------------------------------------------------------------------------
// Helper: execute lark-cli command via Bun.spawn
// ---------------------------------------------------------------------------

async function execLarkCli(args: string[]): Promise<{
  success: boolean;
  output: string;
  error?: string;
}> {
  try {
    const proc = Bun.spawn(["lark-cli", ...args], {
      stdout: "pipe",
      stderr: "pipe",
    });

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    if (exitCode !== 0) {
      return {
        success: false,
        output: stdout,
        error: stderr || `lark-cli exited with code ${exitCode}`,
      };
    }

    return { success: true, output: stdout };
  } catch (err) {
    return {
      success: false,
      output: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ---------------------------------------------------------------------------
// Tool: lark-im-send
// ---------------------------------------------------------------------------

const imSendSchema = z.object({
  chatId: z.string().describe("飞书群聊 / 会话 ID"),
  text: z.string().describe("要发送的消息文本"),
});

type ImSendInput = z.infer<typeof imSendSchema>;

const larkImSendTool = buildTool<ImSendInput>({
  name: "lark-im-send",
  description:
    "通过飞书 lark-cli 发送即时消息到指定群聊或会话。",
  inputSchema: imSendSchema,
  dangerLevel: "normal",
  isConcurrencySafe: true,
  async call(input) {
    return execLarkCli([
      "im",
      "+messages-send",
      "--chat-id",
      input.chatId,
      "--text",
      input.text,
      "--format",
      "json",
    ]);
  },
});

// ---------------------------------------------------------------------------
// Tool: lark-im-reply
// ---------------------------------------------------------------------------

const imReplySchema = z.object({
  messageId: z.string().describe("要回复的消息 ID"),
  text: z.string().describe("回复内容"),
});

type ImReplyInput = z.infer<typeof imReplySchema>;

const larkImReplyTool = buildTool<ImReplyInput>({
  name: "lark-im-reply",
  description: "通过飞书 lark-cli 回复指定消息。",
  inputSchema: imReplySchema,
  dangerLevel: "normal",
  isConcurrencySafe: true,
  async call(input) {
    return execLarkCli([
      "im",
      "+messages-reply",
      "--message-id",
      input.messageId,
      "--text",
      input.text,
      "--format",
      "json",
    ]);
  },
});

// ---------------------------------------------------------------------------
// Tool: lark-calendar-agenda
// ---------------------------------------------------------------------------

const calendarAgendaSchema = z.object({});

type CalendarAgendaInput = z.infer<typeof calendarAgendaSchema>;

const larkCalendarAgendaTool = buildTool<CalendarAgendaInput>({
  name: "lark-calendar-agenda",
  description: "通过飞书 lark-cli 查看当前日程安排。",
  inputSchema: calendarAgendaSchema,
  dangerLevel: "normal",
  isConcurrencySafe: true,
  async call() {
    return execLarkCli(["calendar", "+agenda", "--format", "json"]);
  },
});

// ---------------------------------------------------------------------------
// Tool: lark-task-create
// ---------------------------------------------------------------------------

const taskCreateSchema = z.object({
  title: z.string().describe("任务标题"),
  description: z.string().optional().describe("任务描述（可选）"),
});

type TaskCreateInput = z.infer<typeof taskCreateSchema>;

const larkTaskCreateTool = buildTool<TaskCreateInput>({
  name: "lark-task-create",
  description: "通过飞书 lark-cli 创建一个新任务。",
  inputSchema: taskCreateSchema,
  dangerLevel: "normal",
  isConcurrencySafe: true,
  async call(input) {
    const args = ["task", "+create", "--title", input.title];
    if (input.description) {
      args.push("--description", input.description);
    }
    args.push("--format", "json");
    return execLarkCli(args);
  },
});

// ---------------------------------------------------------------------------
// Tool: lark-docs-create
// ---------------------------------------------------------------------------

const docsCreateSchema = z.object({
  title: z.string().describe("文档标题"),
  content: z.string().describe("文档内容（Markdown 格式）"),
});

type DocsCreateInput = z.infer<typeof docsCreateSchema>;

const larkDocsCreateTool = buildTool<DocsCreateInput>({
  name: "lark-docs-create",
  description: "通过飞书 lark-cli 创建一篇新文档。",
  inputSchema: docsCreateSchema,
  dangerLevel: "normal",
  isConcurrencySafe: true,
  async call(input) {
    return execLarkCli([
      "docs",
      "+create",
      "--title",
      input.title,
      "--markdown",
      input.content,
      "--format",
      "json",
    ]);
  },
});

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * 创建并返回所有飞书 lark-cli 工具。
 */
export function createLarkTools(): Tool[] {
  return [
    larkImSendTool,
    larkImReplyTool,
    larkCalendarAgendaTool,
    larkTaskCreateTool,
    larkDocsCreateTool,
  ];
}
