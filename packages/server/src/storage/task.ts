import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Task, TaskStatus } from "@nexora/shared"
import { appendJsonl, readJsonl } from "./jsonl"

export interface CreateTaskInput {
  title: string
  description: string
  acceptanceCriteria?: string[]
  assignee?: string
  verifier?: string
  parentTaskId?: string
  dependsOn?: string[]
  maxVerifyAttempts?: number
}

export interface ListTasksFilter {
  status?: TaskStatus
  assignee?: string
}

/**
 * TaskStore — 基于 JSONL 的 Task 存储。
 *
 * 文件格式：data/tasks/{channelId}.jsonl
 *   每行为一个 Task 对象，同一 id 可有多行（追加更新），读取时取最后一条（last wins）。
 */
export class TaskStore {
  constructor(private readonly dir: string) {}

  async create(channelId: string, input: CreateTaskInput): Promise<Task> {
    await mkdir(this.dir, { recursive: true })

    const now = new Date().toISOString()
    const task: Task = {
      id: crypto.randomUUID(),
      channelId,
      title: input.title,
      description: input.description,
      acceptanceCriteria: input.acceptanceCriteria ?? [],
      status: "todo",
      assignee: input.assignee,
      verifier: input.verifier,
      parentTaskId: input.parentTaskId,
      dependsOn: input.dependsOn ?? [],
      verifyCount: 0,
      maxVerifyAttempts: input.maxVerifyAttempts ?? 3,
      evidence: [],
      createdAt: now,
      updatedAt: now,
    }

    await appendJsonl(this.filePath(channelId), task)
    return task
  }

  async list(channelId: string, filter?: ListTasksFilter): Promise<Task[]> {
    const lines = await readJsonl<Task>(this.filePath(channelId))
    let tasks = this.deduplicateById(lines)

    if (filter?.status) {
      tasks = tasks.filter((t) => t.status === filter.status)
    }
    if (filter?.assignee) {
      tasks = tasks.filter((t) => t.assignee === filter.assignee)
    }
    return tasks
  }

  async get(channelId: string, taskId: string): Promise<Task | null> {
    const lines = await readJsonl<Task>(this.filePath(channelId))
    // 取最后一条匹配行（last wins）
    let latest: Task | null = null
    for (const line of lines) {
      if (line.id === taskId) {
        latest = line
      }
    }
    return latest
  }

  async update(channelId: string, taskId: string, patch: Partial<Omit<Task, "id" | "channelId" | "createdAt">>): Promise<Task> {
    const current = await this.get(channelId, taskId)
    if (!current) throw new Error(`Task ${taskId} not found in channel ${channelId}`)

    const updated: Task = {
      ...current,
      ...patch,
      id: current.id,
      channelId: current.channelId,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    }

    await appendJsonl(this.filePath(channelId), updated)
    return updated
  }

  /**
   * 返回所有依赖已完成（dependsOn 中所有 task 的 status 为 done）且状态为 todo 的任务。
   */
  async getReadyTasks(channelId: string): Promise<Task[]> {
    const all = await this.list(channelId)
    const doneIds = new Set(all.filter((t) => t.status === "done").map((t) => t.id))

    return all.filter((t) => {
      if (t.status !== "todo") return false
      return t.dependsOn.every((depId) => doneIds.has(depId))
    })
  }

  async delete(channelId: string, taskId: string): Promise<void> {
    const current = await this.get(channelId, taskId)
    if (!current) throw new Error(`Task ${taskId} not found in channel ${channelId}`)

    // 过滤掉该 task 的所有行后重写文件
    const allLines = await readJsonl<Task>(this.filePath(channelId))
    const filtered = allLines.filter((t) => t.id !== taskId)
    const content = filtered.map((l) => JSON.stringify(l)).join("\n") + (filtered.length > 0 ? "\n" : "")
    await writeFile(this.filePath(channelId), content, "utf-8")
  }

  /** 同一 id 取最后一条（last wins）。 */
  private deduplicateById(tasks: Task[]): Task[] {
    const map = new Map<string, Task>()
    for (const t of tasks) {
      map.set(t.id, t)
    }
    return Array.from(map.values())
  }

  private filePath(channelId: string): string {
    return join(this.dir, `${channelId}.jsonl`)
  }
}
