import { describe, it, expect, beforeEach } from "bun:test";
import { join } from "node:path";
import { AgentRegistry } from "./registry.js";
import { loadAgentsFromDirectory } from "./loader.js";

describe("loadAgentsFromDirectory", () => {
  let registry: AgentRegistry;

  beforeEach(() => {
    registry = new AgentRegistry();
  });

  it("should load agent YAML files from the agents/ directory", async () => {
    const agentsDir = join(import.meta.dir, "../../../../agents");
    await loadAgentsFromDirectory(agentsDir, registry);

    expect(registry.has("router")).toBe(true);
    expect(registry.has("code-assistant")).toBe(true);
    expect(registry.has("workflow-manager")).toBe(true);
    expect(registry.list()).toHaveLength(3);

    const router = registry.get("router")!;
    expect(router.model).toBe("cheap");
    expect(router.tools).toContain("AgentTool");
    expect(router.tools).toContain("WorkflowTool");
    expect(router.memoryScope).toBe("global");

    const codeAssistant = registry.get("code-assistant")!;
    expect(codeAssistant.autoUpgrade).toBe(true);
    expect(codeAssistant.memoryScope).toBe("project");
    expect(codeAssistant.tools).toContain("BashTool");

    const workflowManager = registry.get("workflow-manager")!;
    expect(workflowManager.autoUpgrade).toBe(true);
    expect(workflowManager.memoryScope).toBe("project");
    expect(workflowManager.tools).toContain("FileWriteTool");
    expect(workflowManager.tools).toContain("GlobTool");
  });

  it("should warn but not throw when directory does not exist", async () => {
    const fakeDir = join(import.meta.dir, "../../../../nonexistent-agents");
    await expect(
      loadAgentsFromDirectory(fakeDir, registry),
    ).resolves.toBeUndefined();
    expect(registry.list()).toHaveLength(0);
  });
});
