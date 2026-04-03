import { join } from "node:path";
import { appendJsonl, readJsonl } from "../storage/jsonl.js";
import { getCostDir } from "../storage/paths.js";

export interface CostEntry {
  date: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  source: string; // e.g. "agent:router", "workflow:deploy", "fixer:xxx"
}

export interface CostSummary {
  totalCost: number;
  totalTokens: number;
  byModel: Record<string, number>;
}

export class CostTracker {
  private costDir: string;

  constructor(costDir?: string) {
    this.costDir = costDir ?? getCostDir();
  }

  /**
   * Record a single cost entry.
   * Entries are stored in monthly JSONL files (e.g. "2026-04.jsonl").
   */
  async record(entry: CostEntry): Promise<void> {
    const month = entry.date.slice(0, 7); // "2026-04"
    const filePath = join(this.costDir, `${month}.jsonl`);
    await appendJsonl(filePath, entry);
  }

  /**
   * Read all cost entries for a given month.
   * @param yearMonth - Format "YYYY-MM", e.g. "2026-04"
   */
  async getMonthly(yearMonth: string): Promise<CostEntry[]> {
    const filePath = join(this.costDir, `${yearMonth}.jsonl`);
    return readJsonl<CostEntry>(filePath);
  }

  /**
   * Get a summary of costs for a given month.
   * @param yearMonth - Format "YYYY-MM", e.g. "2026-04"
   */
  async getSummary(yearMonth: string): Promise<CostSummary> {
    const entries = await this.getMonthly(yearMonth);

    let totalCost = 0;
    let totalTokens = 0;
    const byModel: Record<string, number> = {};

    for (const entry of entries) {
      totalCost += entry.cost;
      totalTokens += entry.inputTokens + entry.outputTokens;
      byModel[entry.model] = (byModel[entry.model] ?? 0) + entry.cost;
    }

    return { totalCost, totalTokens, byModel };
  }
}
