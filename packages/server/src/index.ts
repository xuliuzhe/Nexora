import { Hono } from "hono";
import { cors } from "hono/cors";
import { bootstrap } from "./bootstrap.js";
import { createChannelRoutes } from "./routes/channels.js";
import { createThreadRoutes } from "./routes/threads.js";
import { createTaskRoutes } from "./routes/tasks.js";
import { createAgentRoutes } from "./routes/agents.js";
import { createCostRoutes, costRoutes } from "./routes/cost.js";
import { createSkillRoutes } from "./routes/skills.js";
import { createPresetRoutes } from "./routes/presets.js";
import { createFeishuRoutes } from "./routes/feishu.js";
import { createSettingsRoutes } from "./routes/settings.js";
import { workflowsRoutes } from "./routes/workflows.js";
import { websocketHandler, broadcast } from "./routes/ws.js";
import { FeishuListener } from "./feishu/index.js";

export { broadcast };

const rootInfo = {
  name: "Nexora",
  version: "3.0.0",
  status: "running",
  endpoints: {
    health: "/health",
    channels: "/api/channels",
    threads: "/api/threads",
    agents: "/api/agents",
    workflows: "/api/workflows",
    cost: "/api/cost?month=YYYY-MM",
  },
};

// ---------------------------------------------------------------------------
// Base app (echo / fallback mode)
// ---------------------------------------------------------------------------

export const app = new Hono();

app.use("*", cors());
app.get("/", (c) => c.json(rootInfo));
app.get("/health", (c) => c.json({ status: "ok", version: "3.0.0" }));
app.route("/api/cost", costRoutes);
app.route("/api/workflows", workflowsRoutes);

// ---------------------------------------------------------------------------
// WebSocket upgrade wrapper
// ---------------------------------------------------------------------------

type BunServer = { upgrade: (req: Request) => boolean };

function withWebSocketUpgrade(honoFetch: typeof app.fetch) {
  return function fetch(req: Request, server: BunServer) {
    const url = new URL(req.url);
    if (url.pathname === "/ws" && server.upgrade(req)) {
      return undefined;
    }
    return honoFetch(req, server as never);
  };
}

// ---------------------------------------------------------------------------
// Start with real deps from bootstrap
// ---------------------------------------------------------------------------

const port = Number(process.env.PORT ?? 3000);

async function start() {
  try {
    const deps = await bootstrap();

    const realApp = new Hono();
    realApp.use("*", cors());
    realApp.get("/", (c) => c.json(rootInfo));
    realApp.get("/health", (c) => c.json({ status: "ok", version: "3.0.0" }));

    realApp.route(
      "/api/channels",
      createChannelRoutes({
        channelStore: deps.channelStore,
        channelService: deps.channelService,
      }),
    );

    realApp.route(
      "/api/threads",
      createThreadRoutes({
        channelStore: deps.channelStore,
      }),
    );

    realApp.route(
      "/api/channels/:channelId/tasks",
      createTaskRoutes({ taskStore: deps.taskStore, channelStore: deps.channelStore }),
    );

    realApp.route(
      "/api/agents",
      createAgentRoutes({ agentsDir: deps.agentsDir, channelStore: deps.channelStore }),
    );

    realApp.route(
      "/api/cost",
      createCostRoutes({ costTracker: deps.costTracker }),
    );

    realApp.route("/api/workflows", workflowsRoutes);
    realApp.route("/api/skills", createSkillRoutes());
    realApp.route("/api/presets", createPresetRoutes());
    realApp.route("/api/settings", createSettingsRoutes());

    // Feishu bots management API
    realApp.route("/api/feishu/bots", createFeishuRoutes());

    // Start Feishu listener (lark-cli event +subscribe)
    const feishuListener = new FeishuListener(deps.channelStore, deps.channelService);
    await feishuListener.start();

    console.log(`Nexora v3 server starting on port ${port}`);

    return {
      port,
      fetch: withWebSocketUpgrade(realApp.fetch),
      websocket: websocketHandler,
    };
  } catch (err) {
    console.warn(
      "[bootstrap] 初始化失败，使用 echo 模式:",
      err instanceof Error ? err.message : err,
    );
    console.log(`Nexora v3 server starting on port ${port} (echo mode)`);

    return {
      port,
      fetch: withWebSocketUpgrade(app.fetch),
      websocket: websocketHandler,
    };
  }
}

const server = await start();

export default server;
