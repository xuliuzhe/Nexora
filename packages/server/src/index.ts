import { Hono } from "hono";
import { cors } from "hono/cors";
import { chatRoutes, createChatRoutes } from "./routes/chat.js";
import { bootstrap } from "./bootstrap.js";

export const app = new Hono();

app.use("*", cors());
app.get("/health", (c) => c.json({ status: "ok", version: "0.2.0" }));

// Start with echo routes (used by tests that import `app` directly)
app.route("/api/chat", chatRoutes);

const port = Number(process.env.PORT ?? 3000);

// ---------------------------------------------------------------------------
// Bootstrap real LLM integration (non-blocking)
// ---------------------------------------------------------------------------

async function start() {
  try {
    const deps = await bootstrap();

    // Replace chat routes with real LLM-backed routes
    const realChatRoutes = createChatRoutes({
      agentExecutor: deps.agentExecutor,
      agentRegistry: deps.agentRegistry,
    });

    // Create a new app with the real routes
    const realApp = new Hono();
    realApp.use("*", cors());
    realApp.get("/health", (c) =>
      c.json({ status: "ok", version: "0.2.0" }),
    );
    realApp.route("/api/chat", realChatRoutes);

    console.log(`Nexora server starting on port ${port} (LLM mode)`);

    return {
      port,
      fetch: realApp.fetch,
    };
  } catch (err) {
    console.warn(
      `[bootstrap] LLM 初始化失败，使用 echo 模式:`,
      err instanceof Error ? err.message : err,
    );
    console.log(`Nexora server starting on port ${port} (echo mode)`);

    return {
      port,
      fetch: app.fetch,
    };
  }
}

const server = await start();

export default server;
