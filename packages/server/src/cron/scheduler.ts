import { parseCron, shouldRunNow } from "./parser.js";

export interface CronJob {
  id: string;
  cron: string; // cron 表达式
  workflowId: string; // 要触发的工作流 ID
  notify: boolean; // 完成后是否通知
  enabled: boolean;
}

interface JobEntry {
  job: CronJob;
  timer: Timer | null;
}

export class CronScheduler {
  private jobs: Map<string, JobEntry> = new Map();
  private checkInterval: Timer | null = null;
  private executor: ((workflowId: string) => Promise<void>) | null = null;

  /**
   * 添加定时任务
   */
  addJob(job: CronJob): void {
    // 如果已存在同 ID 的任务，先移除
    if (this.jobs.has(job.id)) {
      this.removeJob(job.id);
    }
    this.jobs.set(job.id, { job, timer: null });
  }

  /**
   * 移除定时任务
   */
  removeJob(id: string): void {
    const entry = this.jobs.get(id);
    if (entry) {
      if (entry.timer) {
        clearTimeout(entry.timer);
      }
      this.jobs.delete(id);
    }
  }

  /**
   * 列出所有任务
   */
  listJobs(): CronJob[] {
    return Array.from(this.jobs.values()).map((e) => e.job);
  }

  /**
   * 启动调度器 — 每分钟检查一次是否有 job 需要执行
   */
  start(executor: (workflowId: string) => Promise<void>): void {
    this.executor = executor;

    // 每 60 秒检查一次
    this.checkInterval = setInterval(() => {
      this.tick();
    }, 60_000);

    // 立即执行一次检查
    this.tick();
  }

  /**
   * 停止调度器
   */
  stop(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
    this.executor = null;
  }

  /**
   * 单次 tick：检查所有 job，匹配当前时间则执行。
   * 标记为 public 以便测试直接调用。
   */
  tick(): void {
    if (!this.executor) return;
    const now = new Date();

    for (const [, entry] of this.jobs) {
      if (!entry.job.enabled) continue;

      try {
        const parsed = parseCron(entry.job.cron);
        if (shouldRunNow(parsed, now)) {
          // fire-and-forget；不阻塞 tick 循环
          this.executor(entry.job.workflowId)?.catch((err) => {
            console.error(
              `[CronScheduler] Job "${entry.job.id}" failed:`,
              err,
            );
          });
        }
      } catch (err) {
        console.error(
          `[CronScheduler] Invalid cron for job "${entry.job.id}":`,
          err,
        );
      }
    }
  }
}
