#!/usr/bin/env bun
/**
 * 解析 agency-agents 仓库中的角色文件，提取 frontmatter 数据
 * 用法: bun scripts/parse-agents.ts /tmp/agency-agents
 */
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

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

function parseFrontmatter(content: string): {
  frontmatter: Record<string, string>;
  body: string;
} {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: content };
  }

  const [, fmRaw, body] = match;
  const frontmatter: Record<string, string> = {};

  for (const line of fmRaw.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim();
      let value = line.slice(colonIdx + 1).trim();
      // 移除引号
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      frontmatter[key] = value;
    }
  }

  return { frontmatter, body };
}

function toId(name: string, categoryDir: string): string {
  const base = name
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const catSlug = categoryDir
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-");
  return `${catSlug}-${base}`;
}

function categoryDirFromPath(filePath: string): string {
  return basename(dirname(filePath));
}

function categoryNameFromDir(dir: string): string {
  const categoryMap: Record<string, string> = {
    academic: "学术",
    design: "设计",
    engineering: "工程",
    "game-development": "游戏开发",
    integrations: "集成",
    marketing: "营销",
    "paid-media": "付费媒体",
    product: "产品",
    "project-management": "项目管理",
    sales: "销售",
    "spatial-computing": "空间计算",
    specialized: "专业领域",
    strategy: "战略",
    support: "支持",
    testing: "测试",
    examples: "示例",
    "mcp-memory": "MCP 记忆",
  };
  return categoryMap[dir] || dir;
}

async function findMdFiles(dir: string): Promise<string[]> {
  const files: string[] = [];

  async function walk(current: string) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== ".git" && entry.name !== ".github") {
          await walk(fullPath);
        }
      } else if (
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        entry.name !== "README.md" &&
        !entry.name.startsWith("CONTRIBUTING")
      ) {
        files.push(fullPath);
      }
    }
  }

  await walk(dir);
  return files;
}

async function main() {
  const repoPath = process.argv[2] || "/tmp/agency-agents";

  try {
    await stat(repoPath);
  } catch {
    console.error(`Error: ${repoPath} does not exist`);
    process.exit(1);
  }

  const mdFiles = await findMdFiles(repoPath);
  console.log(`Found ${mdFiles.length} markdown files`);

  const presets: AgentPreset[] = [];

  for (const file of mdFiles) {
    const content = await readFile(file, "utf-8");
    const { frontmatter, body } = parseFrontmatter(content);

    if (!frontmatter.name) {
      console.log(`Skipping ${file} - no name in frontmatter`);
      continue;
    }

    const categoryDir = categoryDirFromPath(file);
    const category = categoryNameFromDir(categoryDir);
    const preset: AgentPreset = {
      id: toId(frontmatter.name, categoryDir),
      name: frontmatter.name,
      description: frontmatter.description || "",
      emoji: frontmatter.emoji || "🤖",
      color: frontmatter.color || "gray",
      vibe: frontmatter.vibe || frontmatter.description || "",
      category,
      systemPrompt: body.trim(),
    };

    presets.push(preset);
  }

  // 按分类和名称排序
  presets.sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    return a.name.localeCompare(b.name);
  });

  const output = {
    version: 1,
    source: "https://github.com/msitarzewski/agency-agents",
    generatedAt: new Date().toISOString(),
    count: presets.length,
    presets,
  };

  const outPath = join(process.cwd(), "data/presets/agents.json");
  await writeFile(outPath, JSON.stringify(output, null, 2));
  console.log(`Wrote ${presets.length} agent presets to ${outPath}`);

  // 打印分类统计
  const byCategory = presets.reduce(
    (acc, p) => {
      acc[p.category] = (acc[p.category] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );
  console.log("\nBy category:");
  for (const [cat, count] of Object.entries(byCategory).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat}: ${count}`);
  }
}

main();
