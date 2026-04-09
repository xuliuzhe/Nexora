import { describe, expect, test } from "bun:test";
import {
  parseDelegations,
  stripDelegationDirectives,
  buildMembersBlock,
  findAgentByDisplayName,
  validateDelegateInput,
  buildDelegateToolSchema,
  type ChannelMember,
  MAX_DELEGATE_DEPTH,
} from "./delegateTool";

const testMembers: ChannelMember[] = [
  { name: "programmer", displayName: "程序员小张", description: "全栈开发" },
  { name: "architect", displayName: "架构师老王", description: "系统架构设计" },
  { name: "tester", displayName: "测试工程师小李", description: "测试和质量保证" },
];

describe("parseDelegations", () => {
  test("parses single delegation directive", () => {
    const text = `我来处理这个问题。
<!-- DELEGATE: 程序员小张 -->
请修复 src/utils.ts 中的空指针问题
<!-- /DELEGATE -->
等他完成后我来审查。`;

    const delegations = parseDelegations(text);
    expect(delegations).toHaveLength(1);
    expect(delegations[0].targetAgent).toBe("程序员小张");
    expect(delegations[0].task).toBe("请修复 src/utils.ts 中的空指针问题");
  });

  test("parses multiple delegation directives", () => {
    const text = `需要两个任务并行：
<!-- DELEGATE: 程序员小张 -->
实现新的 API 端点
<!-- /DELEGATE -->
同时：
<!-- DELEGATE: 测试工程师小李 -->
准备测试用例
<!-- /DELEGATE -->`;

    const delegations = parseDelegations(text);
    expect(delegations).toHaveLength(2);
    expect(delegations[0].targetAgent).toBe("程序员小张");
    expect(delegations[1].targetAgent).toBe("测试工程师小李");
  });

  test("returns empty array when no delegation", () => {
    const text = "这是普通回复，没有委托指令。";
    expect(parseDelegations(text)).toHaveLength(0);
  });

  test("handles multiline task description", () => {
    const text = `<!-- DELEGATE: 架构师老王 -->
请审查以下代码：
1. src/api/handler.ts
2. src/utils/validation.ts

重点关注错误处理
<!-- /DELEGATE -->`;

    const delegations = parseDelegations(text);
    expect(delegations).toHaveLength(1);
    expect(delegations[0].task).toContain("请审查以下代码");
    expect(delegations[0].task).toContain("重点关注错误处理");
  });
});

describe("stripDelegationDirectives", () => {
  test("removes delegation directives from text", () => {
    const text = `开始处理任务。
<!-- DELEGATE: 程序员小张 -->
修复 bug
<!-- /DELEGATE -->
等待结果。`;

    const cleaned = stripDelegationDirectives(text);
    expect(cleaned).toBe("开始处理任务。\n\n等待结果。");
    expect(cleaned).not.toContain("DELEGATE");
  });

  test("handles text with no directives", () => {
    const text = "普通文本内容";
    expect(stripDelegationDirectives(text)).toBe("普通文本内容");
  });
});

describe("buildMembersBlock", () => {
  test("builds member list excluding self", () => {
    const block = buildMembersBlock(testMembers, "programmer");
    // Member list section should contain others
    expect(block).toContain("架构师老王");
    expect(block).toContain("测试工程师小李");
    // The member list itself should not have self (but example may mention any name)
    const memberListSection = block.split("## 委托任务")[0];
    expect(memberListSection).not.toContain("程序员小张");
  });

  test("returns empty string when only self in channel", () => {
    const singleMember: ChannelMember[] = [
      { name: "programmer", displayName: "程序员小张", description: "开发" },
    ];
    const block = buildMembersBlock(singleMember, "programmer");
    expect(block).toBe("");
  });

  test("includes delegation syntax example", () => {
    const block = buildMembersBlock(testMembers, "programmer");
    expect(block).toContain("<!-- DELEGATE:");
    expect(block).toContain("<!-- /DELEGATE -->");
  });
});

describe("findAgentByDisplayName", () => {
  test("finds by display name", () => {
    const member = findAgentByDisplayName("程序员小张", testMembers);
    expect(member?.name).toBe("programmer");
  });

  test("finds by internal name", () => {
    const member = findAgentByDisplayName("architect", testMembers);
    expect(member?.name).toBe("architect");
  });

  test("returns undefined for non-existent agent", () => {
    const member = findAgentByDisplayName("不存在的人", testMembers);
    expect(member).toBeUndefined();
  });
});

describe("validateDelegateInput", () => {
  test("validates correct input", () => {
    const input = { agent: "程序员小张", task: "完成任务" };
    const result = validateDelegateInput(input, testMembers);
    expect(result.agent).toBe("programmer"); // Uses internal name
    expect(result.task).toBe("完成任务");
    expect(result.waitForResult).toBe(true);
  });

  test("throws for missing agent", () => {
    expect(() => validateDelegateInput({ task: "任务" }, testMembers)).toThrow(
      "'agent' must be a non-empty string"
    );
  });

  test("throws for missing task", () => {
    expect(() =>
      validateDelegateInput({ agent: "程序员小张" }, testMembers)
    ).toThrow("'task' must be a non-empty string");
  });

  test("throws for non-existent agent", () => {
    const input = { agent: "不存在", task: "任务" };
    expect(() => validateDelegateInput(input, testMembers)).toThrow(
      'Agent "不存在" not found'
    );
  });
});

describe("buildDelegateToolSchema", () => {
  test("builds schema with agent enum", () => {
    const schema = buildDelegateToolSchema(testMembers, "programmer");
    expect(schema.name).toBe("delegate");

    const inputSchema = schema.input_schema as {
      properties: { agent: { enum: string[] } };
    };
    expect(inputSchema.properties.agent.enum).toContain("架构师老王");
    expect(inputSchema.properties.agent.enum).toContain("测试工程师小李");
    expect(inputSchema.properties.agent.enum).not.toContain("程序员小张");
  });

  test("handles empty agent list", () => {
    const schema = buildDelegateToolSchema([], "programmer");
    const inputSchema = schema.input_schema as {
      properties: { agent: { enum: string[] } };
    };
    expect(inputSchema.properties.agent.enum).toContain("(无可用成员)");
  });
});

describe("constants", () => {
  test("MAX_DELEGATE_DEPTH is defined", () => {
    expect(MAX_DELEGATE_DEPTH).toBe(5);
  });
});
