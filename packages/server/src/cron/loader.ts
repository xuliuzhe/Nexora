import { readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import type { CronJob } from "./scheduler.js";

/**
 * 从指定目录扫描 YAML 文件，加载 CronJob 定义列表。
 */
export async function loadCronJobs(dir: string): Promise<CronJob[]> {
  await mkdir(dir, { recursive: true });

  const entries = await readdir(dir);
  const yamlFiles = entries.filter(
    (f) => f.endsWith(".yaml") || f.endsWith(".yml"),
  );

  const jobs: CronJob[] = [];
  for (const filename of yamlFiles) {
    const filePath = join(dir, filename);
    const text = await Bun.file(filePath).text();
    const parsed = parse(text) as CronJob;
    if (parsed && parsed.id && parsed.cron) {
      jobs.push({
        id: parsed.id,
        cron: parsed.cron,
        workflowId: parsed.workflowId ?? "",
        notify: parsed.notify ?? false,
        enabled: parsed.enabled ?? true,
      });
    }
  }

  return jobs;
}
