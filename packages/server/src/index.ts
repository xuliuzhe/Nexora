import { Hono } from "hono";
import { cors } from "hono/cors";
import { chatRoutes } from "./routes/chat.js";

export const app = new Hono();

app.use("*", cors());
app.get("/health", (c) => c.json({ status: "ok", version: "0.2.0" }));
app.route("/api/chat", chatRoutes);

const port = Number(process.env.PORT ?? 3000);
console.log(`Nexora server starting on port ${port}`);

export default {
  port,
  fetch: app.fetch,
};
