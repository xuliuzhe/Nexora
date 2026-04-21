import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { getDataDir } from "./paths.js";
import type { SystemSettings } from "@nexora/shared";
import { SystemSettingsSchema } from "@nexora/shared";

// ---------------------------------------------------------------------------
// SystemSettingsStore
// ---------------------------------------------------------------------------

/**
 * 系统设置存储（单例 JSON 文件）
 * 存储路径：data/system/settings.json
 */
export class SystemSettingsStore {
  private readonly filePath: string;

  constructor() {
    this.filePath = `${getDataDir()}/system/settings.json`;
  }

  /**
   * 读取系统设置（不存在时返回默认值）
   */
  async load(): Promise<SystemSettings> {
    if (!existsSync(this.filePath)) {
      return this.getDefaults();
    }

    try {
      const raw = await readFile(this.filePath, "utf-8");
      const parsed = JSON.parse(raw);
      return SystemSettingsSchema.parse(parsed);
    } catch (err) {
      console.error("[system-settings] Load failed, using defaults:", err);
      return this.getDefaults();
    }
  }

  /**
   * 保存系统设置
   */
  async save(settings: SystemSettings): Promise<void> {
    const validated = SystemSettingsSchema.parse(settings);

    // 确保目录存在
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }

    await writeFile(this.filePath, JSON.stringify(validated, null, 2), "utf-8");
    console.log("[system-settings] Saved to", this.filePath);
  }

  /**
   * 更新部分设置（合并）
   */
  async update(partial: Partial<SystemSettings>): Promise<SystemSettings> {
    const current = await this.load();
    const updated: SystemSettings = {
      ...current,
      ...partial,
      user: { ...current.user, ...partial.user },
      features: { ...current.features, ...partial.features },
      llm: partial.llm !== undefined ? partial.llm : current.llm,
    };
    await this.save(updated);
    return updated;
  }

  /**
   * 默认配置
   */
  private getDefaults(): SystemSettings {
    return {
      user: {
        name: "User",
        displayName: undefined,
        email: undefined,
        avatar: undefined,
      },
      features: {
        taskPlanning: false,
        inferRouting: false,
        reflection: false,
      },
      claudeCodePath: "/opt/homebrew/bin/claude",
    };
  }
}
