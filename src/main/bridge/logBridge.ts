/**
 * @deprecated 由 TraceLogger 取代。保留用于向后兼容，将在下个大版本移除。
 */
import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'
import type { BridgeDeps } from './types'
import type { TaskLog } from '../database/repositories/taskLogRepo'

export function registerLogBridge(deps: BridgeDeps) {
  ipcMain.handle(IPC.LOG_LIST, async (_e, userId?: string) => {
    if (userId) return deps.taskLog.getByUserId(userId, 100)
    return deps.taskLog.getToday()
  })

  ipcMain.handle(IPC.LOG_LIST_TREE, async (_e, userId?: string) => {
    const logs: TaskLog[] = userId
      ? deps.taskLog.getByUserId(userId, 200)
      : deps.taskLog.getToday()
    return buildTree(logs)
  })

  ipcMain.handle(IPC.LOG_COST_SUMMARY, async () => {
    return deps.costTracker.getTodaySummary()
  })
}

export interface TaskTreeNode extends TaskLog {
  children: TaskTreeNode[]
}

function buildTree(logs: TaskLog[]): TaskTreeNode[] {
  const map = new Map<string, TaskTreeNode>()
  const roots: TaskTreeNode[] = []

  for (const log of logs) {
    map.set(log.id, { ...log, children: [] })
  }

  for (const node of map.values()) {
    if (node.parent_task_id && map.has(node.parent_task_id)) {
      map.get(node.parent_task_id)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}
