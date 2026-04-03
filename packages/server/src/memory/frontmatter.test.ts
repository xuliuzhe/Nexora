import { describe, test, expect } from "bun:test";
import { parseFrontmatter, formatFrontmatter } from "./frontmatter";

describe("parseFrontmatter", () => {
  test("解析标准 frontmatter", () => {
    const content = `---
name: 项目架构
description: Nexora v2 技术栈和关键决策
type: knowledge
updatedAt: 2026-04-03
---

具体记忆内容...`;

    const { meta, body } = parseFrontmatter(content);
    expect(meta.name).toBe("项目架构");
    expect(meta.description).toBe("Nexora v2 技术栈和关键决策");
    expect(meta.type).toBe("knowledge");
    expect(meta.updatedAt).toBe("2026-04-03");
    expect(body).toBe("具体记忆内容...");
  });

  test("没有 frontmatter 时返回空 meta", () => {
    const content = "# 标题\n\n正文内容";
    const { meta, body } = parseFrontmatter(content);
    expect(meta).toEqual({});
    expect(body).toBe(content);
  });

  test("只有开头 --- 没有结尾时返回空 meta", () => {
    const content = "---\nname: test\n没有结尾分隔符";
    const { meta, body } = parseFrontmatter(content);
    expect(meta).toEqual({});
    expect(body).toBe(content);
  });

  test("处理空值的 frontmatter 字段", () => {
    const content = `---
name:
description: 有描述
---

正文`;

    const { meta, body } = parseFrontmatter(content);
    expect(meta.name).toBe("");
    expect(meta.description).toBe("有描述");
    expect(body).toBe("正文");
  });

  test("处理值中包含冒号的情况", () => {
    const content = `---
name: 时间格式
description: 格式如 HH:MM:SS
---

内容`;

    const { meta } = parseFrontmatter(content);
    expect(meta.name).toBe("时间格式");
    expect(meta.description).toBe("格式如 HH:MM:SS");
  });
});

describe("formatFrontmatter", () => {
  test("格式化为标准 frontmatter", () => {
    const meta = {
      name: "测试记忆",
      type: "knowledge",
    };
    const body = "记忆内容";

    const result = formatFrontmatter(meta, body);
    expect(result).toBe("---\nname: 测试记忆\ntype: knowledge\n---\n\n记忆内容");
  });

  test("空 meta 生成空 frontmatter", () => {
    const result = formatFrontmatter({}, "正文");
    expect(result).toBe("---\n---\n\n正文");
  });

  test("roundtrip：解析后再格式化保持一致", () => {
    const meta = {
      name: "项目架构",
      description: "关键决策",
      type: "knowledge",
    };
    const body = "具体内容\n\n多行正文";

    const formatted = formatFrontmatter(meta, body);
    const parsed = parseFrontmatter(formatted);

    expect(parsed.meta).toEqual(meta);
    expect(parsed.body).toBe(body);
  });
});
