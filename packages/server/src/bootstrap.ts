import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { ChannelStore } from "./storage/channel.js";
import { TaskStore } from "./storage/task.js";
import { SystemSettingsStore } from "./storage/systemSettings.js";
import { getChannelsDir, getTasksDir, getAgentsDir } from "./storage/paths.js";
import { loadAllAgents } from "./agent/loader.js";
import { CostTracker } from "./cost/tracker.js";
import { ChannelService } from "./services/channelService.js";
import { HandoffTracker } from "./services/handoff.js";
import { TaskPlanner } from "./services/taskPlanner.js";
import { TaskOrchestrator } from "./services/taskOrchestrator.js";
import { ReflectionService } from "./services/reflection/index.js";
import type { ModelConfig, LLMSettings } from "./services/agentRunner.js";
import type { SystemSettings } from "@nexora/shared";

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

function buildModelConfig(settings: SystemSettings): ModelConfig {
  return {
    cheap: settings.llm?.cheap?.model ?? "claude-haiku-4-5",
    standard: settings.llm?.standard?.model ?? "claude-sonnet-4-5",
    expensive: settings.llm?.expensive?.model ?? "claude-opus-4-5",
  };
}

function buildLLMSettings(settings: SystemSettings): LLMSettings {
  const result: LLMSettings = {};

  if (!settings.llm) return result;

  for (const tier of ["cheap", "standard", "expensive"] as const) {
    const cfg = settings.llm[tier];
    if (cfg?.apiKey && cfg?.model) {
      result[tier] = {
        apiKey: cfg.apiKey,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
      };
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
  // 1. Load system settings from data/system/settings.json
  const settingsStore = new SystemSettingsStore();
  const systemSettings = await settingsStore.load();

  // 1.5. Apply claudeCodePath
  if (systemSettings.claudeCodePath && !process.env.CLAUDE_CODE_PATH) {
    process.env.CLAUDE_CODE_PATH = systemSettings.claudeCodePath;
  }

  // 2. Build model config and LLM settings
  const modelConfig = buildModelConfig(systemSettings);
  const llmSettings = buildLLMSettings(systemSettings);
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

  // 6.6. Create ReflectionService (only if enabled + llm configured)
  const reflectionService = systemSettings.features.reflection && llmSettings.cheap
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
    systemSettings, // 注入 systemSettings
  });

  // 7.5. Create TaskPlanner + TaskOrchestrator (only if taskPlanning enabled)
  const taskPlanner = systemSettings.features.taskPlanning && llmSettings.cheap
    ? new TaskPlanner(taskStore, llmSettings.cheap)
    : new TaskPlanner(taskStore, undefined); // 无 LLM 则仅规则检测
  const taskOrchestrator = new TaskOrchestrator(taskStore);
  channelService.setOrchestration(taskPlanner, taskOrchestrator);

  if (systemSettings.features.taskPlanning && llmSettings.cheap) {
    console.log("[bootstrap] TaskPlanner 已启用 (LLM 支持)");
  }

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
