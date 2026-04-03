import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CostTracker, type CostEntry } from "./tracker.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCostEntry(overrides?: Partial<CostEntry>): CostEntry {
  return {
    date: "2026-04-03",
    model: "claude-3-5-sonnet",
    provider: "anthropic",
    inputTokens: 1000,
    outputTokens: 500,
    cost: 0.015,
    source: "agent:router",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("CostTracker", () => {
  let tmpDir: string;
  let tracker: CostTracker;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), "nexora-cost-test-"));
    tracker = new CostTracker(tmpDir);
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("record writes an entry and getMonthly reads it back", async () => {
    const entry = makeCostEntry();
    await tracker.record(entry);

    const entries = await tracker.getMonthly("2026-04");
    expect(entries).toHaveLength(1);
    expect(entries[0].model).toBe("claude-3-5-sonnet");
    expect(entries[0].cost).toBe(0.015);
    expect(entries[0].source).toBe("agent:router");
  });

  test("record appends multiple entries to the same month", async () => {
    await tracker.record(makeCostEntry({ cost: 0.01 }));
    await tracker.record(makeCostEntry({ cost: 0.02 }));
    await tracker.record(makeCostEntry({ cost: 0.03 }));

    const entries = await tracker.getMonthly("2026-04");
    expect(entries).toHaveLength(3);
    expect(entries[0].cost).toBe(0.01);
    expect(entries[1].cost).toBe(0.02);
    expect(entries[2].cost).toBe(0.03);
  });

  test("entries are stored in separate files per month", async () => {
    await tracker.record(makeCostEntry({ date: "2026-04-01" }));
    await tracker.record(makeCostEntry({ date: "2026-05-15" }));

    const april = await tracker.getMonthly("2026-04");
    const may = await tracker.getMonthly("2026-05");

    expect(april).toHaveLength(1);
    expect(may).toHaveLength(1);
  });

  test("getMonthly returns empty array for non-existent month", async () => {
    const entries = await tracker.getMonthly("2025-01");
    expect(entries).toEqual([]);
  });

  test("getSummary computes totalCost correctly", async () => {
    await tracker.record(makeCostEntry({ cost: 0.01 }));
    await tracker.record(makeCostEntry({ cost: 0.02 }));
    await tracker.record(makeCostEntry({ cost: 0.03 }));

    const summary = await tracker.getSummary("2026-04");
    // Use toBeCloseTo to avoid floating-point issues
    expect(summary.totalCost).toBeCloseTo(0.06, 6);
  });

  test("getSummary computes totalTokens correctly", async () => {
    await tracker.record(
      makeCostEntry({ inputTokens: 100, outputTokens: 50 }),
    );
    await tracker.record(
      makeCostEntry({ inputTokens: 200, outputTokens: 100 }),
    );

    const summary = await tracker.getSummary("2026-04");
    expect(summary.totalTokens).toBe(450); // (100+50) + (200+100)
  });

  test("getSummary groups costs by model", async () => {
    await tracker.record(
      makeCostEntry({ model: "claude-3-5-sonnet", cost: 0.01 }),
    );
    await tracker.record(
      makeCostEntry({ model: "claude-3-5-sonnet", cost: 0.02 }),
    );
    await tracker.record(
      makeCostEntry({ model: "gpt-4o-mini", cost: 0.005 }),
    );

    const summary = await tracker.getSummary("2026-04");
    expect(summary.byModel["claude-3-5-sonnet"]).toBeCloseTo(0.03, 6);
    expect(summary.byModel["gpt-4o-mini"]).toBeCloseTo(0.005, 6);
  });

  test("getSummary returns zeros for non-existent month", async () => {
    const summary = await tracker.getSummary("2099-12");
    expect(summary.totalCost).toBe(0);
    expect(summary.totalTokens).toBe(0);
    expect(summary.byModel).toEqual({});
  });
});
