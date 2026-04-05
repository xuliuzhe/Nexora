import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { CreateTaskSchema, UpdateTaskSchema, TaskStatusSchema } from "@nexora/shared";
import type { TaskStore } from "../storage/task.js";
import type { ChannelStore } from "../storage/channel.js";
import { validateTransition } from "../services/taskStateMachine.js";
import { broadcast } from "./ws.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TaskRouteDeps {
  taskStore: TaskStore;
  channelStore: ChannelStore;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function requireParam(c: { req: { param: (k: string) => string | undefined } }, key: string): string {
  const val = c.req.param(key);
  if (!val) throw new Error(`Missing path param: ${key}`);
  return val;
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createTaskRoutes(deps: TaskRouteDeps) {
  const app = new Hono();

  // GET / — list tasks (optional ?status= filter)
  app.get("/", async (c) => {
    const channelId = requireParam(c, "channelId");
    const statusRaw = c.req.query("status");

    const filter = statusRaw
      ? { status: TaskStatusSchema.parse(statusRaw) }
      : undefined;

    const tasks = await deps.taskStore.list(channelId, filter);
    return c.json(tasks);
  });

  // POST / — create task
  app.post("/", zValidator("json", CreateTaskSchema), async (c) => {
    const channelId = requireParam(c, "channelId");
    const body = c.req.valid("json");

    const channel = await deps.channelStore.get(channelId);
    if (!channel) return c.json({ error: "Channel not found" }, 404);

    const task = await deps.taskStore.create(channelId, body);

    broadcast({ type: "task_update", channelId, task });

    return c.json(task, 201);
  });

  // PATCH /:taskId — update task with state machine validation
  app.patch("/:taskId", zValidator("json", UpdateTaskSchema), async (c) => {
    const channelId = requireParam(c, "channelId");
    const taskId = requireParam(c, "taskId");
    const body = c.req.valid("json");

    if (body.status) {
      const current = await deps.taskStore.get(channelId, taskId);
      if (!current) return c.json({ error: "Task not found" }, 404);

      if (!validateTransition(current.status, body.status)) {
        return c.json(
          { error: `Invalid transition: ${current.status} -> ${body.status}` },
          400,
        );
      }
    }

    try {
      const updated = await deps.taskStore.update(channelId, taskId, body);
      broadcast({ type: "task_update", channelId, task: updated });
      return c.json(updated);
    } catch {
      return c.json({ error: "Task not found" }, 404);
    }
  });

  // DELETE /:taskId — delete task
  app.delete("/:taskId", async (c) => {
    const channelId = requireParam(c, "channelId");
    const taskId = requireParam(c, "taskId");

    try {
      await deps.taskStore.delete(channelId, taskId);
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "Task not found" }, 404);
    }
  });

  return app;
}
