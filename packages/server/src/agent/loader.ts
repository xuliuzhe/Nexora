import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { AgentConfigSchema } from "@nexora/shared";
import { AgentRegistry } from "./registry.js";

/**
 * 从指定目录加载所有 .yaml/.yml Agent 定义文件，
 * 用 AgentConfigSchema 校验后注册到 AgentRegistry。
 *
 * 目录不存在时仅输出警告，不抛出错误。
 */
export async function loadAgentsFromDirectory(
  dir: string,
  registry: AgentRegistry,
): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      (err as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      console.warn(`[agent-loader] agents 目录不存在，跳过加载: ${dir}`);
      return;
    }
    throw err;
  }

  const yamlFiles = entries.filter(
    (f) => f.endsWith(".yaml") || f.endsWith(".yml"),
  );

  for (const file of yamlFiles) {
    const filePath = join(dir, file);
    try {
      const raw = await readFile(filePath, "utf-8");
      const parsed = parseYaml(raw);
      const config = AgentConfigSchema.parse(parsed);
      registry.register(config);
      console.log(`[agent-loader] 已加载 Agent: ${config.name} (${file})`);
    } catch (err) {
      console.error(`[agent-loader] 加载 ${file} 失败:`, err);
    }
  }
}
