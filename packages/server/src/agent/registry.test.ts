import { describe, it, expect, beforeEach } from "bun:test";
import { AgentRegistry } from "./registry.js";
import type { AgentConfig } from "@nexora/shared";

const makeConfig = (overrides: Partial<AgentConfig> = {}): AgentConfig => ({
  name: "test-agent",
  description: "A test agent",
  model: "cheap",
  autoUpgrade: false,
  tools: [],
  memoryScope: "global",
  maxToolRounds: 20,
  maxDepth: 5,
  ...overrides,
});

describe("AgentRegistry", () => {
  let registry: AgentRegistry;

  beforeEach(() => {
    registry = new AgentRegistry();
  });

  it("should register an agent and retrieve it by name", () => {
    const config = makeConfig({ name: "router" });
    registry.register(config);
    expect(registry.get("router")).toEqual(config);
  });

  it("should return undefined for unknown agent name", () => {
    expect(registry.get("nonexistent")).toBeUndefined();
  });

  it("should list all registered agents", () => {
    const a = makeConfig({ name: "agent-a" });
    const b = makeConfig({ name: "agent-b" });
    registry.register(a);
    registry.register(b);

    const list = registry.list();
    expect(list).toHaveLength(2);
    expect(list).toContainEqual(a);
    expect(list).toContainEqual(b);
  });

  it("should return true for has() when agent exists", () => {
    registry.register(makeConfig({ name: "router" }));
    expect(registry.has("router")).toBe(true);
  });

  it("should return false for has() when agent does not exist", () => {
    expect(registry.has("unknown")).toBe(false);
  });

  it("should overwrite when registering agent with same name", () => {
    registry.register(makeConfig({ name: "dup", description: "first" }));
    registry.register(makeConfig({ name: "dup", description: "second" }));

    expect(registry.get("dup")?.description).toBe("second");
    expect(registry.list()).toHaveLength(1);
  });

  it("should return an empty list when no agents registered", () => {
    expect(registry.list()).toEqual([]);
  });
});
