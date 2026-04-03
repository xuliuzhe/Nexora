import { Hono } from "hono";
import { cors } from "hono/cors";
import { chatRoutes, createChatRoutes } from "./routes/chat.js";
import { proposalRoutes } from "./routes/proposals.js";
import {
  settingsRoutes,
  toolsRoutes,
  agentsRoutes,
  createSettingsRoutes,
  createToolsRoutes,
  createAgentsRoutes,
} from "./routes/settings.js";
import { tracesRoutes } from "./routes/traces.js";
import { workflowsRoutes } from "./routes/workflows.js";
import { costRoutes, createCostRoutes } from "./routes/cost.js";
import { bootstrap } from "./bootstrap.js";
import { websocketHandler, broadcast } from "./routes/ws.js";

export { broadcast };

const rootInfo = {
  name: "Nexora",
  version: "0.2.0",
  status: "running",
  endpoints: {
    health: "/health",
    chat: "/api/chat/conversations",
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
app.route("/api/chat", chatRoutes);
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

    // Replace chat routes with real LLM-backed routes
    const realChatRoutes = createChatRoutes({
      agentExecutor: deps.agentExecutor,
      agentRegistry: deps.agentRegistry,
    });

    // Settings/tools/agents routes with real deps
    const settingsDeps = {
      toolRegistry: deps.toolRegistry,
      agentRegistry: deps.agentRegistry,
      llmInfo: (deps as any).llmInfo,
    };
    const realSettingsRoutes = createSettingsRoutes(settingsDeps);
    const realToolsRoutes = createToolsRoutes(settingsDeps);
    const realAgentsRoutes = createAgentsRoutes(settingsDeps);

    // Cost routes with real CostTracker
    const realCostRoutes = createCostRoutes({ costTracker: deps.costTracker });

    // Create a new app with the real routes
    const realApp = new Hono();
    realApp.use("*", cors());
    realApp.get("/", (c) => c.json(rootInfo));
    realApp.get("/health", (c) =>
      c.json({ status: "ok", version: "0.2.0" }),
    );
    realApp.route("/api/chat", realChatRoutes);
    realApp.route("/api/proposals", proposalRoutes);
    realApp.route("/api/settings", realSettingsRoutes);
    realApp.route("/api/tools", realToolsRoutes);
    realApp.route("/api/agents", realAgentsRoutes);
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
