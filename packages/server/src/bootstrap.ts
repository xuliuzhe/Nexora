import { resolve, join } from "node:path";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import type { LLMClient, LLMClientConfig } from "./engine/api/types.js";
import { createLLMClient } from "./engine/api/factory.js";
import { ToolRegistry } from "./engine/tools/registry.js";
import { bashTool } from "./engine/tools/bash/bashTool.js";
import { fileReadTool } from "./engine/tools/fileRead/fileReadTool.js";
import { fileWriteTool } from "./engine/tools/fileWrite/fileWriteTool.js";
import { grepTool } from "./engine/tools/grep/grepTool.js";
import { globTool } from "./engine/tools/glob/globTool.js";
import { fileEditTool } from "./engine/tools/fileEdit/fileEditTool.js";
import { webFetchTool } from "./engine/tools/webFetch/webFetchTool.js";
import { AgentRegistry } from "./agent/registry.js";
import { loadAgentsFromDirectory } from "./agent/loader.js";
import { AgentExecutor } from "./services/agentExecutor.js";
import { createAgentTool } from "./engine/tools/agentTool/agentTool.js";
import { createLarkTools } from "./lark/tools.js";
import { getMemoryDir, getChannelsDir, getTasksDir } from "./storage/paths.js";
import { loadWorkflowsFromDir } from "./workflow/parser.js";
import { WorkflowExecutor } from "./workflow/executor.js";
import { createWorkflowTool } from "./engine/tools/workflowTool/workflowTool.js";
import { CostTracker } from "./cost/tracker.js";
import { ChannelStore } from "./storage/channel.js";
import { TaskStore } from "./storage/task.js";
import { AgentStatusManager } from "./services/agentStatus.js";
import { ChannelService } from "./services/channelService.js";

// ---------------------------------------------------------------------------
// Settings types
// ---------------------------------------------------------------------------

interface LLMSettings {
  provider: "anthropic" | "openai-compat";
  apiKey: string;
  baseUrl?: string;
  model: string;
}

interface LarkSettings {
  enabled: boolean;
}

interface NexoraSettings {
  cheap: LLMSettings;
  expensive: LLMSettings;
  lark?: LarkSettings;
}

// ---------------------------------------------------------------------------
// Bootstrap result
// ---------------------------------------------------------------------------

export interface BootstrapResult {
  agentExecutor: AgentExecutor;
  agentRegistry: AgentRegistry;
  toolRegistry: ToolRegistry;
  costTracker: CostTracker;
  channelStore: ChannelStore;
  taskStore: TaskStore;
  agentStatus: AgentStatusManager;
  channelService: ChannelService;
  agentsDir: string;
  cheapClient: LLMClient;
  llmInfo: {
    cheap: { provider: string; model: string; baseUrl?: string };
    expensive: { provider: string; model: string; baseUrl?: string };
  };
}

// ---------------------------------------------------------------------------
// Config loading
// ---------------------------------------------------------------------------

async function loadSettingsFile(): Promise<NexoraSettings | null> {
  const paths = [
    resolve(process.cwd(), ".nexora", "settings.json"),
    resolve(process.cwd(), "..", "..", ".nexora", "settings.json"), // monorepo root
    resolve(process.cwd(), "..", ".nexora", "settings.json"),
  ];

  for (const p of paths) {
    try {
      const raw = await readFile(p, "utf-8");
      return JSON.parse(raw) as NexoraSettings;
    } catch {
      // file not found or parse error — try next
    }
  }
  return null;
}

/** Find a directory by checking cwd, then parent dirs (for monorepo subpackage). */
function findDir(name: string): string {
  const candidates = [
    resolve(process.cwd(), name),
    resolve(process.cwd(), "..", "..", name),
    resolve(process.cwd(), "..", name),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0]; // fallback to cwd-relative
}

function buildLLMConfig(
  tier: "cheap" | "expensive",
  fileSettings: NexoraSettings | null,
): LLMClientConfig {
  const prefix = tier === "cheap" ? "NEXORA_CHEAP" : "NEXORA_EXPENSIVE";

  const envProvider = process.env[`${prefix}_PROVIDER`] as
    | LLMClientConfig["provider"]
    | undefined;
  const envApiKey = process.env[`${prefix}_API_KEY`];
  const envBaseUrl = process.env[`${prefix}_BASE_URL`];
  const envModel = process.env[`${prefix}_MODEL`];

  // Priority: env vars > settings file
  const fileTier = fileSettings?.[tier];

  const provider = envProvider ?? fileTier?.provider;
  const apiKey = envApiKey ?? fileTier?.apiKey;
  const model = envModel ?? fileTier?.model;
  const baseUrl = envBaseUrl ?? fileTier?.baseUrl;

  if (!provider) {
    throw new Error(
      `缺少 ${tier} LLM 配置: provider。设置环境变量 ${prefix}_PROVIDER 或在 .nexora/settings.json 中配置。`,
    );
  }
  if (!apiKey) {
    throw new Error(
      `缺少 ${tier} LLM 配置: apiKey。设置环境变量 ${prefix}_API_KEY 或在 .nexora/settings.json 中配置。`,
    );
  }
  if (!model) {
    throw new Error(
      `缺少 ${tier} LLM 配置: model。设置环境变量 ${prefix}_MODEL 或在 .nexora/settings.json 中配置。`,
    );
  }

  return { provider, apiKey, model, baseUrl };
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

export async function bootstrap(): Promise<BootstrapResult> {
  // 1. Load settings file (optional)
  const fileSettings = await loadSettingsFile();

  // 2. Create LLM clients
  const cheapConfig = buildLLMConfig("cheap", fileSettings);
  const expensiveConfig = buildLLMConfig("expensive", fileSettings);

  const cheapClient = createLLMClient(cheapConfig);
  const expensiveClient = createLLMClient(expensiveConfig);

  console.log(
    `[bootstrap] LLM clients 已创建: cheap=${cheapConfig.provider}/${cheapConfig.model}, expensive=${expensiveConfig.provider}/${expensiveConfig.model}`,
  );

  // 3. Register built-in tools
  const toolRegistry = new ToolRegistry();
  toolRegistry.register(bashTool);
  toolRegistry.register(fileReadTool);
  toolRegistry.register(fileWriteTool);
  toolRegistry.register(grepTool);
  toolRegistry.register(globTool);
  toolRegistry.register(fileEditTool);
  toolRegistry.register(webFetchTool);
  console.log(
    "[bootstrap] 内置工具已注册: bash, file_read, file_write, grep, glob, file_edit, web_fetch",
  );

  // 3.1 如果配置了飞书，注册 lark 工具
  if (fileSettings?.lark?.enabled) {
    const larkTools = createLarkTools();
    for (const tool of larkTools) {
      toolRegistry.register(tool);
    }
    console.log(
      `[bootstrap] 飞书工具已注册: ${larkTools.map((t) => t.name).join(", ")}`,
    );
  }

  // 4. Load agent YAML definitions
  const agentRegistry = new AgentRegistry();
  const agentsDir = findDir("agents");
  await loadAgentsFromDirectory(agentsDir, agentRegistry);
  console.log(
    `[bootstrap] 已加载 ${agentRegistry.list().length} 个 Agent 定义`,
  );

  // 5. Create AgentExecutor
  const memoryDir = getMemoryDir();
  const agentExecutor = new AgentExecutor({
    cheapClient,
    expensiveClient,
    toolRegistry,
    memoryDir,
  });

  // 6. Register AgentTool (allows agents to invoke sub-agents)
  const agentTool = createAgentTool({ agentRegistry, agentExecutor });
  toolRegistry.register(agentTool);
  console.log("[bootstrap] AgentTool 已注册");

  // 7. Load workflows and register WorkflowTool
  const workflowsDir = findDir("workflows");
  let workflows: Awaited<ReturnType<typeof loadWorkflowsFromDir>> = [];
  try {
    workflows = await loadWorkflowsFromDir(workflowsDir);
    console.log(`[bootstrap] 已加载 ${workflows.length} 个工作流定义`);
  } catch {
    console.log("[bootstrap] 未找到 workflows 目录，跳过工作流加载");
  }

  const workflowExecutor = new WorkflowExecutor(toolRegistry);
  const workflowTool = createWorkflowTool({
    executor: workflowExecutor,
    workflows,
  });
  toolRegistry.register(workflowTool);
  console.log("[bootstrap] WorkflowTool 已注册");

  // 8. Create CostTracker
  const costTracker = new CostTracker();
  console.log("[bootstrap] CostTracker 已创建");

  // 9. Create Channel/Task stores and service
  const channelStore = new ChannelStore(getChannelsDir(), getTasksDir());
  const taskStore = new TaskStore(getTasksDir());
  const agentStatus = new AgentStatusManager();

  // Initialize agent statuses
  const agentNames = [...new Set(agentRegistry.list().map((a) => a.name))];
  agentStatus.initializeAll(agentNames);

  const channelService = new ChannelService({
    channelStore,
    taskStore,
    agentExecutor,
    agentRegistry,
    agentStatus,
  });

  // 10. Ensure default #all channel exists + DM channels for each agent
  await ensureDefaultChannels(channelStore, agentNames);

  console.log("[bootstrap] 初始化完成");

  return {
    agentExecutor,
    agentRegistry,
    toolRegistry,
    costTracker,
    channelStore,
    taskStore,
    agentStatus,
    channelService,
    agentsDir,
    cheapClient,
    llmInfo: {
      cheap: {
        provider: cheapConfig.provider,
        model: cheapConfig.model,
        baseUrl: cheapConfig.baseUrl,
      },
      expensive: {
        provider: expensiveConfig.provider,
        model: expensiveConfig.model,
        baseUrl: expensiveConfig.baseUrl,
      },
    },
  };
}

async function ensureDefaultChannels(
  store: ChannelStore,
  agentNames: string[],
): Promise<void> {
  const existing = await store.list();
  const existingNames = new Set(existing.map((ch) => ch.name));

  // Create #all channel with all agents
  if (!existingNames.has("#all")) {
    await store.create({
      name: "#all",
      type: "channel",
      description: "所有成员的默认频道",
      members: ["user", ...agentNames],
    });
    console.log("[bootstrap] 已创建默认频道 #all");
  }

  // Create DM channel for each agent
  for (const name of agentNames) {
    const dmName = `DM:${name}`;
    if (!existingNames.has(dmName)) {
      await store.create({
        name: dmName,
        type: "dm",
        members: ["user", name],
      });
      console.log(`[bootstrap] 已创建 DM 频道 ${dmName}`);
    }
  }
}
