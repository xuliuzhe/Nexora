import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { ChannelStore } from "./storage/channel.js";
import { TaskStore } from "./storage/task.js";
import { getChannelsDir, getTasksDir, getAgentsDir } from "./storage/paths.js";
import { loadAllAgents } from "./agent/loader.js";
import { CostTracker } from "./cost/tracker.js";
import { ChannelService } from "./services/channelService.js";
import { HandoffTracker } from "./services/handoff.js";
import { TaskPlanner } from "./services/taskPlanner.js";
import { TaskOrchestrator } from "./services/taskOrchestrator.js";
import { ReflectionService } from "./services/reflection/index.js";
import type { ModelConfig, LLMSettings } from "./services/agentRunner.js";

// ---------------------------------------------------------------------------
// Settings types
// ---------------------------------------------------------------------------

interface ModelSettings {
  apiKey?: string;
  baseUrl?: string;
  model: string;
}

interface NexoraSettings {
  cheap?: ModelSettings;
  standard?: ModelSettings;
  expensive?: ModelSettings;
  claudeCodePath?: string;
}

// ---------------------------------------------------------------------------
// Bootstrap result
// ---------------------------------------------------------------------------

export interface BootstrapResult {
  channelStore: ChannelStore;
  taskStore: TaskStore;
  agentsDir: string;
  modelConfig: ModelConfig;
  llmSettings: LLMSettings;
  handoffTracker: HandoffTracker;
  channelService: ChannelService;
  costTracker: CostTracker;
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

async function loadSettingsFile(): Promise<NexoraSettings | null> {
  const paths = [
    resolve(process.cwd(), ".nexora", "settings.json"),
    resolve(process.cwd(), "..", "..", ".nexora", "settings.json"),
    resolve(process.cwd(), "..", ".nexora", "settings.json"),
  ];

  for (const p of paths) {
    try {
      const raw = await readFile(p, "utf-8");
      return JSON.parse(raw) as NexoraSettings;
    } catch {
      // try next path
    }
  }
  return null;
}

/** Find a directory by checking cwd, then parent dirs (monorepo subpackage). */
function findDir(name: string): string {
  const candidates = [
    resolve(process.cwd(), name),
    resolve(process.cwd(), "..", "..", name),
    resolve(process.cwd(), "..", name),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0]; // fallback
}

function buildModelConfig(settings: NexoraSettings | null): ModelConfig {
  return {
    cheap: process.env.NEXORA_CHEAP_MODEL
      ?? settings?.cheap?.model
      ?? "claude-haiku-4-5",
    standard: process.env.NEXORA_STANDARD_MODEL
      ?? settings?.standard?.model
      ?? "claude-sonnet-4-5",
    expensive: process.env.NEXORA_EXPENSIVE_MODEL
      ?? settings?.expensive?.model
      ?? "claude-opus-4-5",
  };
}

function buildLLMSettings(settings: NexoraSettings | null, modelConfig: ModelConfig): LLMSettings {
  const result: LLMSettings = {};
  for (const tier of ["cheap", "standard", "expensive"] as const) {
    const s = settings?.[tier];
    const apiKey = s?.apiKey ?? process.env.ANTHROPIC_API_KEY;
    const model = s?.model ?? modelConfig[tier]; // 兜底用 modelConfig（含环境变量和默认值）
    if (apiKey && model) {
      result[tier] = { apiKey, baseUrl: s?.baseUrl, model };
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Ensure default channels
// ---------------------------------------------------------------------------

async function ensureDefaultChannels(
  store: ChannelStore,
  agentNames: string[],
): Promise<void> {
  const existing = await store.list();
  const existingNames = new Set(existing.map((ch) => ch.name));

  if (!existingNames.has("#all")) {
    await store.create({
      name: "#all",
      type: "channel",
      members: ["user", ...agentNames],
    });
    console.log("[bootstrap] 已创建默认频道 #all");
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

export async function bootstrap(): Promise<BootstrapResult> {
  // 1. Load settings
  const fileSettings = await loadSettingsFile();

  // 1.5. Apply claudeCodePath from settings if not set via env
  if (fileSettings?.claudeCodePath && !process.env.CLAUDE_CODE_PATH) {
    process.env.CLAUDE_CODE_PATH = fileSettings.claudeCodePath;
  }

  // 2. Build model config
  const modelConfig = buildModelConfig(fileSettings);
  const llmSettings = buildLLMSettings(fileSettings, modelConfig);
  console.log(
    `[bootstrap] 模型配置: cheap=${modelConfig.cheap}, standard=${modelConfig.standard}`,
  );

  // 3. Find agents directory
  const rawAgentsDir = getAgentsDir();
  const agentsDir = existsSync(rawAgentsDir) ? rawAgentsDir : findDir("agents");

  // 4. Load all agents
  const agents = await loadAllAgents(agentsDir);
  const agentNames = Array.from(agents.keys());
  console.log(`[bootstrap] 已加载 ${agents.size} 个 Agent`);

  // 5. Create stores
  const channelStore = new ChannelStore(getChannelsDir());
  const taskStore = new TaskStore(getTasksDir());

  // 6. Create HandoffTracker
  const handoffTracker = new HandoffTracker();

  // 6.5. Create CostTracker
  const costTracker = new CostTracker();

  // 6.6. Create ReflectionService (uses cheap model for cost efficiency)
  const reflectionService = llmSettings.cheap
    ? new ReflectionService(llmSettings.cheap)
    : null;
  if (reflectionService) {
    console.log("[bootstrap] ReflectionService 已启用 (cheap model)");
  }

  // 7. Create ChannelService
  const channelService = new ChannelService({
    channelStore,
    taskStore,
    agentsDir,
    modelConfig,
    llmSettings,
    handoffTracker,
    costTracker,
    reflectionService: reflectionService ?? undefined,
  });

  // 7.5. Create TaskPlanner + TaskOrchestrator and wire into ChannelService
  const cheapLlm = llmSettings.cheap;
  const taskPlanner = new TaskPlanner(taskStore, cheapLlm);
  const taskOrchestrator = new TaskOrchestrator(taskStore);
  channelService.setOrchestration(taskPlanner, taskOrchestrator);

  // 8. Ensure default channels
  await ensureDefaultChannels(channelStore, agentNames);

  console.log("[bootstrap] 初始化完成");

  return {
    channelStore,
    taskStore,
    agentsDir,
    modelConfig,
    llmSettings,
    handoffTracker,
    channelService,
    costTracker,
  };
}
