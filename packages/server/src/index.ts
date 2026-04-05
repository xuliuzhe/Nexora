import { Hono } from "hono";
import { cors } from "hono/cors";
import { proposalRoutes } from "./routes/proposals.js";
import {
  settingsRoutes,
  toolsRoutes,
  agentsRoutes,
  createSettingsRoutes,
  createToolsRoutes,
} from "./routes/settings.js";
import { tracesRoutes } from "./routes/traces.js";
import { workflowsRoutes } from "./routes/workflows.js";
import { costRoutes, createCostRoutes } from "./routes/cost.js";
import { createChannelRoutes } from "./routes/channels.js";
import { createTaskRoutes } from "./routes/tasks.js";
import { createAgentRoutes } from "./routes/agents.js";
import { createThreadRoutes } from "./routes/threads.js";
import { bootstrap } from "./bootstrap.js";
import { websocketHandler, broadcast } from "./routes/ws.js";
import { getMemoryDir } from "./storage/paths.js";

export { broadcast };

const rootInfo = {
  name: "Nexora",
  version: "0.2.0",
  status: "running",
  endpoints: {
    health: "/health",
    channels: "/api/channels",
    agents: "/api/agents",
    tools: "/api/tools",
    workflows: "/api/workflows",
    traces: "/api/traces",
    cost: "/api/cost?month=YYYY-MM",
    proposals: "/api/proposals",
    settings: "/api/settings",
  },
};

export const app = new Hono();

app.use("*", cors());
app.get("/", (c) => c.json(rootInfo));
app.get("/health", (c) => c.json({ status: "ok", version: "0.2.0" }));

// Start with echo routes (used by tests that import `app` directly)
app.route("/api/proposals", proposalRoutes);
app.route("/api/settings", settingsRoutes);
app.route("/api/tools", toolsRoutes);
app.route("/api/agents", agentsRoutes);
app.route("/api/traces", tracesRoutes);
app.route("/api/workflows", workflowsRoutes);
app.route("/api/cost", costRoutes);

const port = Number(process.env.PORT ?? 3000);

// ---------------------------------------------------------------------------
// Bootstrap real LLM integration (non-blocking)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// WebSocket 升级处理：包装 Hono fetch，在 /ws 路径上拦截升级请求
// ---------------------------------------------------------------------------

function withWebSocketUpgrade(honoFetch: typeof app.fetch) {
  return function fetch(req: Request, server: any) {
    const url = new URL(req.url);
    if (url.pathname === "/ws" && server.upgrade(req)) {
      // 升级成功，Bun 会调用 websocket handler
      return undefined;
    }
    return honoFetch(req, server);
  };
}

async function start() {
  try {
    const deps = await bootstrap();

    // Settings/tools routes with real deps
    const settingsDeps = {
      toolRegistry: deps.toolRegistry,
      agentRegistry: deps.agentRegistry,
      llmInfo: deps.llmInfo,
      agentStatus: deps.agentStatus,
    };
    const realSettingsRoutes = createSettingsRoutes(settingsDeps);
    const realToolsRoutes = createToolsRoutes(settingsDeps);

    // Cost routes with real CostTracker
    const realCostRoutes = createCostRoutes({ costTracker: deps.costTracker });

    // Channel routes
    const channelRoutes = createChannelRoutes({
      channelStore: deps.channelStore,
      channelService: deps.channelService,
    });

    // Task routes (mounted per channel)
    const taskRoutes = createTaskRoutes({
      taskStore: deps.taskStore,
      agentRegistry: deps.agentRegistry,
    });

    // Unified agent routes (CRUD + memory + workspace)
    const agentRoutes = createAgentRoutes({
      agentRegistry: deps.agentRegistry,
      agentStatus: deps.agentStatus,
      agentsDir: deps.agentsDir,
      memoryDir: getMemoryDir(),
      channelStore: deps.channelStore,
      cheapClient: deps.cheapClient,
    });

    // Threads routes
    const threadRoutes = createThreadRoutes({ channelStore: deps.channelStore });

    // Create a new app with the real routes
    const realApp = new Hono();

    // Wire agent status changes → WS broadcast
    deps.agentStatus.onStatusChange((name, status) => {
      broadcast({
        type: "agent_status",
        taskId: name,
        timestamp: Date.now(),
        data: { name, status },
      });
    });

    realApp.use("*", cors());
    realApp.get("/", (c) => c.json(rootInfo));
    realApp.get("/health", (c) =>
      c.json({ status: "ok", version: "0.2.0" }),
    );
    realApp.route("/api/channels", channelRoutes);
    realApp.route("/api/channels/:channelId/tasks", taskRoutes);
    realApp.route("/api/threads", threadRoutes);
    realApp.route("/api/agents", agentRoutes);
    realApp.route("/api/proposals", proposalRoutes);
    realApp.route("/api/settings", realSettingsRoutes);
    realApp.route("/api/tools", realToolsRoutes);
    realApp.route("/api/traces", tracesRoutes);
    realApp.route("/api/workflows", workflowsRoutes);
    realApp.route("/api/cost", realCostRoutes);

    console.log(`Nexora server starting on port ${port} (LLM mode)`);

    return {
      port,
      fetch: withWebSocketUpgrade(realApp.fetch),
      websocket: websocketHandler,
    };
  } catch (err) {
    console.warn(
      `[bootstrap] LLM 初始化失败，使用 echo 模式:`,
      err instanceof Error ? err.message : err,
    );
    console.log(`Nexora server starting on port ${port} (echo mode)`);

    return {
      port,
      fetch: withWebSocketUpgrade(app.fetch),
      websocket: websocketHandler,
    };
  }
}

const server = await start();

export default server;
