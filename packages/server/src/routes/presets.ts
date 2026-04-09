import { Hono } from "hono";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { getDataDir } from "../storage/paths.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AgentPreset {
  id: string;
  name: string;
  description: string;
  emoji: string;
  color: string;
  vibe: string;
  category: string;
  systemPrompt: string;
}

interface PresetsData {
  version: number;
  source: string;
  generatedAt: string;
  count: number;
  presets: AgentPreset[];
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

let cachedPresets: PresetsData | null = null;
let cacheTime = 0;
const CACHE_TTL = 60_000; // 1 minute

function findPresetsFile(): string {
  // 尝试多个候选路径（兼容从 packages/server 或项目根运行）
  const candidates = [
    join(getDataDir(), "presets", "agents.json"),
    resolve(process.cwd(), "data", "presets", "agents.json"),
    resolve(process.cwd(), "..", "..", "data", "presets", "agents.json"),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0]; // fallback
}

async function loadPresets(): Promise<PresetsData> {
  const now = Date.now();
  if (cachedPresets && now - cacheTime < CACHE_TTL) {
    return cachedPresets;
  }

  const filePath = findPresetsFile();
  const content = await readFile(filePath, "utf-8");
  cachedPresets = JSON.parse(content) as PresetsData;
  cacheTime = now;
  return cachedPresets;
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

export function createPresetRoutes() {
  const app = new Hono();

  // GET /agents — list all agent presets
  // Query params: ?q=search&category=工程
  app.get("/agents", async (c) => {
    try {
      const data = await loadPresets();
      const q = c.req.query("q")?.toLowerCase();
      const category = c.req.query("category");

      let presets = data.presets;

      // Filter by category
      if (category) {
        presets = presets.filter((p) => p.category === category);
      }

      // Filter by search query
      if (q) {
        presets = presets.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.vibe.toLowerCase().includes(q)
        );
      }

      // Get unique categories for filtering UI
      const categories = [...new Set(data.presets.map((p) => p.category))].sort();

      return c.json({
        total: data.count,
        filtered: presets.length,
        categories,
        presets: presets.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          emoji: p.emoji,
          color: p.color,
          vibe: p.vibe,
          category: p.category,
        })),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, 500);
    }
  });

  // GET /agents/:id — get full preset details including system prompt
  app.get("/agents/:id", async (c) => {
    const id = c.req.param("id");
    try {
      const data = await loadPresets();
      const preset = data.presets.find((p) => p.id === id);

      if (!preset) {
        return c.json({ error: "Preset not found" }, 404);
      }

      return c.json(preset);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, 500);
    }
  });

  return app;
}
