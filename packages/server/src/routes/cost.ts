import { Hono } from "hono";
import { CostTracker } from "../cost/tracker.js";

/**
 * Create cost routes backed by a CostTracker instance.
 */
export function createCostRoutes(deps: { costTracker: CostTracker }) {
  const { costTracker } = deps;

  return new Hono()

    // GET /api/cost?month=2026-04 — return monthly cost entries
    .get("/", async (c) => {
      const month = c.req.query("month");
      if (!month) {
        return c.json({ error: "缺少 month 参数 (格式: YYYY-MM)" }, 400);
      }

      if (!/^\d{4}-\d{2}$/.test(month)) {
        return c.json({ error: "month 参数格式不正确，应为 YYYY-MM" }, 400);
      }

      const entries = await costTracker.getMonthly(month);
      return c.json(entries);
    })

    // GET /api/cost/summary?month=2026-04 — return summary
    .get("/summary", async (c) => {
      const month = c.req.query("month");
      if (!month) {
        return c.json({ error: "缺少 month 参数 (格式: YYYY-MM)" }, 400);
      }

      if (!/^\d{4}-\d{2}$/.test(month)) {
        return c.json({ error: "month 参数格式不正确，应为 YYYY-MM" }, 400);
      }

      const summary = await costTracker.getSummary(month);
      return c.json(summary);
    });
}

/**
 * Standalone cost routes (echo mode / tests).
 * Uses a default CostTracker.
 */
export const costRoutes = createCostRoutes({ costTracker: new CostTracker() });
