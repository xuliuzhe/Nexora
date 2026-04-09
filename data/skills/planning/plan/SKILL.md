---
name: plan
description: 进入规划模式，分析需求并生成结构化实现计划，不执行任何代码
version: 1.0.0
tags: [planning, architecture, design]
---

# 规划模式 (Plan Mode)

## When to Use

当需要：
- 实现复杂功能前进行设计
- 分析重构方案
- 评估技术选型
- 制定实施路线图

## Behavior Constraints

**重要**：在规划模式下，你**不能**执行以下操作：
- ❌ 执行代码或脚本
- ❌ 编辑项目文件（计划文件除外）
- ❌ 运行会修改系统状态的命令
- ❌ 创建、删除或移动文件

**你只能**进行只读操作：
- ✅ 读取文件内容
- ✅ 搜索代码库
- ✅ 分析项目结构
- ✅ 查看 git 历史
- ✅ 编写计划文档

## Output Format

生成的计划文档必须包含以下章节：

```markdown
# [功能名] 实现计划

## Goal
简明描述要实现的目标，包括：
- 用户故事或需求来源
- 预期的最终效果
- 成功标准

## Current Context
- 现有代码结构分析
- 相关文件和模块
- 已有的类似实现
- 技术栈和约束

## Proposed Approach
建议的实现方案：
- 整体架构设计
- 关键技术决策
- 选择该方案的理由

## Step-by-step Plan
详细的实施步骤，每个步骤需要：
- 明确的完成标准
- 预计涉及的文件
- 依赖的前置步骤

### Step 1: [步骤标题]
**目标**: [具体目标]
**文件**:
- 创建: `exact/path/to/file.ts`
- 修改: `exact/path/to/existing.ts:45-67`
**验证**: [如何验证完成]

### Step 2: ...

## Files Likely to Change
| 文件 | 变更类型 | 说明 |
|------|----------|------|
| `src/services/xxx.ts` | 新增 | 主要业务逻辑 |
| `src/types.ts` | 修改 | 添加新类型定义 |

## Tests & Validation
- 单元测试计划
- 集成测试场景
- 手动验证步骤

## Risks & Tradeoffs
- 潜在风险和缓解措施
- 技术债务
- 未决问题（需要进一步讨论）

## Timeline Estimate
- 各步骤预估时间
- 总体工期
```

## Procedure

1. **理解需求**: 仔细阅读用户请求，提取关键需求点
2. **探查代码**: 使用 Read/Glob/Grep 工具分析相关代码
3. **设计方案**: 基于现有架构设计实现方案
4. **分解步骤**: 将大任务拆分为 2-5 分钟可完成的小步骤
5. **编写计划**: 按上述格式输出完整计划
6. **保存计划**: 将计划保存到 `.nexora/plans/YYYY-MM-DD_HHMMSS-{slug}.md`

## Example

用户请求: "给用户系统添加邮箱验证功能"

计划输出示例:

```markdown
# 邮箱验证功能实现计划

## Goal
为用户注册流程添加邮箱验证，确保用户使用真实有效的邮箱地址。

成功标准：
- 注册后发送验证邮件
- 用户点击链接完成验证
- 未验证用户无法使用完整功能

## Current Context
- 用户模块: `src/services/userService.ts`
- 注册逻辑: `src/routes/auth.ts:createUser()`
- 已有邮件工具: `src/utils/mailer.ts`（但未使用）

## Proposed Approach
采用 Token-based 验证：
1. 注册时生成随机 token 并存储
2. 发送包含 token 的验证链接
3. 用户点击后验证 token 并更新状态

选择理由：简单可靠，无需额外依赖

## Step-by-step Plan

### Step 1: 扩展用户模型
**目标**: 添加验证状态字段
**文件**:
- 修改: `src/types/user.ts`
- 修改: `src/storage/userStore.ts`
**验证**: TypeScript 编译通过

### Step 2: 实现 token 生成和存储
**目标**: 创建验证 token 管理逻辑
**文件**:
- 创建: `src/services/verificationService.ts`
**验证**: 单元测试通过

...
```

## Pitfalls

- **计划过于笼统**: 每个步骤必须具体到可执行程度
- **遗漏依赖分析**: 确保识别所有需要修改的文件
- **忽略边界条件**: 考虑错误处理、并发、回滚等场景
- **低估复杂度**: 宁可多估一点时间，留有余量

## Verification

- [ ] 每个步骤都有明确的完成标准
- [ ] 文件路径精确到行号（如适用）
- [ ] 包含测试计划
- [ ] 列出了所有风险和未决问题
