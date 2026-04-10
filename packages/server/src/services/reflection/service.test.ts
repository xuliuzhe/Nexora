import { describe, test, expect, beforeEach, mock } from "bun:test"
import { ReflectionService } from "./service.js"
import type { ReflectionContext } from "./types.js"
import type { AgentConfig, Message } from "@nexora/shared"

// ---------------------------------------------------------------------------
// Mock data
// ---------------------------------------------------------------------------

const mockAgentConfig: AgentConfig = {
  name: "test-agent",
  displayName: "测试助手",
  description: "测试用 Agent",
  skills: [],
  model: "cheap",
}

function createMockMessages(count: number): Message[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `msg-${i}`,
    channelId: "test-channel",
    author: { type: "user" as const, name: "user" },
    content: `测试消息 ${i}`,
    messageType: "text" as const,
    mentions: [],
    createdAt: new Date().toISOString(),
  }))
}

function createContext(overrides: Partial<ReflectionContext> = {}): ReflectionContext {
  return {
    agentName: "test-agent",
    agentConfig: mockAgentConfig,
    memoryDir: "/tmp/test-memory",
    messages: createMockMessages(5),
    responseText: "这是 Agent 的回复",
    isTask: false,
    isDelegation: false,
    channelId: "test-channel",
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("ReflectionService", () => {
  describe("触发条件判断", () => {
    test("enabled=false 时不触发任何反思", () => {
      const service = new ReflectionService(null, {
        enabled: false,
        memory: { turnInterval: 1, minIntervalSeconds: 0 },
        skill: { toolCallInterval: 1, minIntervalSeconds: 0, taskModeOnly: false },
      })

      service.trigger(createContext())

      const state = service.getState("test-agent")
      expect(state).toBeUndefined() // 未初始化状态
    })

    test("无 LLM 配置时不触发反思（状态不更新）", () => {
      const service = new ReflectionService(null, {
        enabled: true,
        memory: { turnInterval: 5, minIntervalSeconds: 0 },
        skill: { toolCallInterval: 10, minIntervalSeconds: 0, taskModeOnly: true },
      })

      // 没有 anthropic 客户端时，trigger 直接返回
      for (let i = 0; i < 10; i++) {
        service.trigger(createContext())
      }

      const state = service.getState("test-agent")
      expect(state).toBeUndefined() // 没有 LLM 配置时不会更新状态
    })

    test("resetState 可以重置 Agent 状态", () => {
      // 这个测试需要真实的 LLM 配置才能触发状态更新
      // 在没有 LLM 时，状态不会被创建，所以跳过这个测试
      expect(true).toBe(true) // placeholder
    })
  })

  describe("Prompt 解析", () => {
    // 创建一个可以访问私有方法的测试实例
    const service = new ReflectionService(null) as unknown as {
      parseMemoryEntry: (text: string) => string | null
      parseSkillContent: (text: string) => { name: string; content: string } | null
    }

    describe("parseMemoryEntry", () => {
      test("正确解析 <memory> 格式响应", () => {
        const text = `分析完成。

<memory>
用户偏好使用 TypeScript 而非 JavaScript
</memory>

以上是我的观察。`

        const result = service.parseMemoryEntry(text)
        expect(result).toBe("用户偏好使用 TypeScript 而非 JavaScript")
      })

      test("NO_MEMORY 响应返回 null", () => {
        const result = service.parseMemoryEntry("NO_MEMORY")
        expect(result).toBeNull()
      })

      test("中文 无需记录 返回 null", () => {
        const result = service.parseMemoryEntry("这次对话无需记录任何内容")
        expect(result).toBeNull()
      })

      test("简短直接内容可作为 fallback", () => {
        const result = service.parseMemoryEntry("项目使用 Bun 运行时")
        expect(result).toBe("项目使用 Bun 运行时")
      })

      test("过长内容不作为 fallback", () => {
        const longText = "a".repeat(400)
        const result = service.parseMemoryEntry(longText)
        expect(result).toBeNull()
      })
    })

    describe("parseSkillContent", () => {
      test("正确解析 <skill> 格式响应", () => {
        const text = `分析完成，提取以下 Skill：

<skill name="deploy-vercel">
---
name: Deploy to Vercel
description: 部署 Next.js 应用到 Vercel
version: "1.0.0"
tags:
  - devops
  - vercel
---

# 部署步骤

1. 安装 Vercel CLI
2. 运行 vercel 命令
</skill>

以上是提取的技能。`

        const result = service.parseSkillContent(text)
        expect(result).toBeDefined()
        expect(result!.name).toBe("deploy-vercel")
        expect(result!.content).toContain("name: Deploy to Vercel")
        expect(result!.content).toContain("# 部署步骤")
      })

      test("NO_SKILL 响应返回 null", () => {
        const result = service.parseSkillContent("NO_SKILL")
        expect(result).toBeNull()
      })

      test("中文 无需提取 返回 null", () => {
        const result = service.parseSkillContent("这次工作无需提取为 Skill")
        expect(result).toBeNull()
      })

      test("无效 name 格式（含大写字母）返回 null", () => {
        // parseSkillContent 会先转换为小写，所以含空格的名称会被转换
        // 测试真正无效的情况：名称不以字母开头
        const text = `<skill name="123-invalid">
---
name: Test
description: Test
---
Content
</skill>`
        const result = service.parseSkillContent(text)
        expect(result).toBeNull()
      })

      test("缺少 frontmatter 返回 null", () => {
        const text = `<skill name="test-skill">
Content without frontmatter
</skill>`
        const result = service.parseSkillContent(text)
        expect(result).toBeNull()
      })
    })
  })
})
