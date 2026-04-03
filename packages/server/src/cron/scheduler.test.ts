import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { CronScheduler, type CronJob } from "./scheduler.js";

describe("CronScheduler", () => {
  let scheduler: CronScheduler;

  beforeEach(() => {
    scheduler = new CronScheduler();
  });

  afterEach(() => {
    scheduler.stop();
  });

  test("addJob 添加任务", () => {
    const job: CronJob = {
      id: "test-1",
      cron: "0 9 * * *",
      workflowId: "wf-1",
      notify: false,
      enabled: true,
    };

    scheduler.addJob(job);
    const jobs = scheduler.listJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0].id).toBe("test-1");
  });

  test("addJob 替换同 ID 的任务", () => {
    scheduler.addJob({
      id: "test-1",
      cron: "0 9 * * *",
      workflowId: "wf-old",
      notify: false,
      enabled: true,
    });

    scheduler.addJob({
      id: "test-1",
      cron: "0 10 * * *",
      workflowId: "wf-new",
      notify: true,
      enabled: true,
    });

    const jobs = scheduler.listJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0].workflowId).toBe("wf-new");
  });

  test("removeJob 移除任务", () => {
    scheduler.addJob({
      id: "test-1",
      cron: "0 9 * * *",
      workflowId: "wf-1",
      notify: false,
      enabled: true,
    });

    scheduler.removeJob("test-1");
    expect(scheduler.listJobs()).toHaveLength(0);
  });

  test("removeJob 不存在的任务不报错", () => {
    expect(() => scheduler.removeJob("nonexistent")).not.toThrow();
  });

  test("listJobs 返回所有任务", () => {
    scheduler.addJob({
      id: "a",
      cron: "0 9 * * *",
      workflowId: "wf-a",
      notify: false,
      enabled: true,
    });
    scheduler.addJob({
      id: "b",
      cron: "0 10 * * *",
      workflowId: "wf-b",
      notify: true,
      enabled: false,
    });

    const jobs = scheduler.listJobs();
    expect(jobs).toHaveLength(2);
    const ids = jobs.map((j) => j.id).sort();
    expect(ids).toEqual(["a", "b"]);
  });

  test("tick 执行匹配的任务", async () => {
    const executed: string[] = [];

    // 使用全通配符，总是匹配
    scheduler.addJob({
      id: "always",
      cron: "* * * * *",
      workflowId: "wf-always",
      notify: false,
      enabled: true,
    });

    scheduler.start(async (wfId) => {
      executed.push(wfId);
    });

    // start 会立即调用一次 tick
    // 等一下让 promise 完成
    await new Promise((r) => setTimeout(r, 50));

    expect(executed).toContain("wf-always");

    scheduler.stop();
  });

  test("tick 不执行 disabled 的任务", async () => {
    const executed: string[] = [];

    scheduler.addJob({
      id: "disabled",
      cron: "* * * * *",
      workflowId: "wf-disabled",
      notify: false,
      enabled: false,
    });

    scheduler.start(async (wfId) => {
      executed.push(wfId);
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(executed).not.toContain("wf-disabled");

    scheduler.stop();
  });

  test("stop 后不再执行", () => {
    const executed: string[] = [];

    scheduler.addJob({
      id: "test",
      cron: "* * * * *",
      workflowId: "wf-test",
      notify: false,
      enabled: true,
    });

    scheduler.start(async (wfId) => {
      executed.push(wfId);
    });

    scheduler.stop();

    // tick 在 stop 后不应执行
    scheduler.tick();
    // executor 已被清空，所以不会有新执行
    // 但 start 时的 tick 可能已经执行了，所以只检查 stop 后的 tick 不生效
    const countBefore = executed.length;
    scheduler.tick();
    expect(executed.length).toBe(countBefore);
  });
});
