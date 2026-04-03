import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  listProposals,
  getProposal,
  createProposal,
  updateProposalStatus,
} from "./proposalStore.js";

describe("proposalStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-proposal-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("createProposal 生成 ID 和时间戳并写入文件", async () => {
    const proposal = await createProposal(dir, {
      type: "workflow",
      status: "pending",
      title: "自动部署流程",
      description: "将部署步骤沉淀为工作流",
      content: { steps: ["build", "deploy"] },
    });

    expect(proposal.id).toBeTruthy();
    expect(proposal.createdAt).toBeTruthy();
    expect(proposal.title).toBe("自动部署流程");
    expect(proposal.status).toBe("pending");
    expect(proposal.type).toBe("workflow");
  });

  test("listProposals 返回所有提议", async () => {
    await createProposal(dir, {
      type: "script",
      status: "pending",
      title: "脚本A",
      description: "描述A",
      content: { code: "echo hello" },
    });

    await createProposal(dir, {
      type: "memory",
      status: "pending",
      title: "记忆B",
      description: "描述B",
      content: { fact: "x=1" },
    });

    const proposals = await listProposals(dir);
    expect(proposals).toHaveLength(2);

    const titles = new Set(proposals.map((p) => p.title));
    expect(titles).toContain("脚本A");
    expect(titles).toContain("记忆B");
  });

  test("listProposals 空目录返回空数组", async () => {
    const proposals = await listProposals(dir);
    expect(proposals).toEqual([]);
  });

  test("getProposal 获取单个提议", async () => {
    const created = await createProposal(dir, {
      type: "workflow",
      status: "pending",
      title: "测试提议",
      description: "测试",
      content: {},
    });

    const fetched = await getProposal(dir, created.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.id).toBe(created.id);
    expect(fetched!.title).toBe("测试提议");
  });

  test("getProposal 不存在返回 null", async () => {
    const result = await getProposal(dir, "nonexistent-id");
    expect(result).toBeNull();
  });

  test("updateProposalStatus 审批提议", async () => {
    const created = await createProposal(dir, {
      type: "workflow",
      status: "pending",
      title: "待审批",
      description: "等待审批",
      content: {},
    });

    await updateProposalStatus(dir, created.id, "approved");
    const updated = await getProposal(dir, created.id);
    expect(updated!.status).toBe("approved");
  });

  test("updateProposalStatus 拒绝提议", async () => {
    const created = await createProposal(dir, {
      type: "script",
      status: "pending",
      title: "待拒绝",
      description: "将被拒绝",
      content: {},
    });

    await updateProposalStatus(dir, created.id, "rejected");
    const updated = await getProposal(dir, created.id);
    expect(updated!.status).toBe("rejected");
  });

  test("updateProposalStatus 不存在的提议抛异常", async () => {
    await expect(
      updateProposalStatus(dir, "no-such-id", "approved"),
    ).rejects.toThrow("Proposal not found");
  });

  test("createProposal 带 sourceTraceId", async () => {
    const proposal = await createProposal(dir, {
      type: "workflow",
      status: "pending",
      title: "带来源",
      description: "有 trace",
      content: {},
      sourceTraceId: "trace-abc-123",
    });

    const fetched = await getProposal(dir, proposal.id);
    expect(fetched!.sourceTraceId).toBe("trace-abc-123");
  });
});
