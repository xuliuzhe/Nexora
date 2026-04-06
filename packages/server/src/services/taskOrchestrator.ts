import type { Task } from "@nexora/shared"
import type { TaskStore } from "../storage/task.js"
import { validateTransition } from "./taskStateMachine.js"
import { broadcast } from "../routes/ws.js"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TaskTriggerCallback {
  (channelId: string, task: Task): Promise<void>
}

// ---------------------------------------------------------------------------
// TaskOrchestrator
// ---------------------------------------------------------------------------

export class TaskOrchestrator {
  private triggerCallback: TaskTriggerCallback | null = null

  constructor(private readonly taskStore: TaskStore) {}

  /**
   * 注册任务触发回调。当 task 变为 executing 时调用。
   */
  onTaskReady(callback: TaskTriggerCallback): void {
    this.triggerCallback = callback
  }

  /**
   * 扫描 channel 中所有就绪的 task（todo + 依赖已完成），
   * 转为 executing 并触发 agent 执行。
   */
  async startReadyTasks(channelId: string): Promise<Task[]> {
    const readyTasks = await this.taskStore.getReadyTasks(channelId)
    const started: Task[] = []

    for (const task of readyTasks) {
      if (!validateTransition("todo", "executing")) continue

      const updated = await this.taskStore.update(channelId, task.id, {
        status: "executing",
        previousStatus: "todo",
      })
      started.push(updated)

      // 广播 task 状态更新
      broadcast({ type: "task_update", channelId, task: updated })

      // 触发 agent 执行
      if (this.triggerCallback && updated.assignee) {
        this.triggerCallback(channelId, updated).catch((err) => {
          console.error(
            `[orchestrator] trigger agent ${updated.assignee} failed:`,
            err,
          )
        })
      }
    }

    return started
  }

  /**
   * 标记 task 为 done，然后触发后续就绪任务。
   */
  async completeTask(channelId: string, taskId: string): Promise<void> {
    const task = await this.taskStore.get(channelId, taskId)
    if (!task) {
      console.error(`[orchestrator] task ${taskId} not found`)
      return
    }

    if (!validateTransition(task.status, "done")) {
      console.error(
        `[orchestrator] invalid transition: ${task.status}→done for task ${taskId}`,
      )
      return
    }

    const updated = await this.taskStore.update(channelId, taskId, {
      status: "done",
      previousStatus: task.status,
    })

    broadcast({ type: "task_update", channelId, task: updated })

    console.log(`[orchestrator] task ${taskId} done, checking downstream tasks`)

    // 触发后续就绪任务
    await this.startReadyTasks(channelId)
  }
}
