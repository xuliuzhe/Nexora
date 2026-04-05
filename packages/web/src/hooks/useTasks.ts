import { useCallback, useEffect, useState } from "react";
import { api, apiDelete, apiPatch, apiPost } from "./api";
import type { WSMessage } from "./useWebSocket";
import type { Task, TaskStatus } from "@nexora/shared";

export type { Task, TaskStatus };

export function useTasks(channelId: string | undefined) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!channelId) return;
    setLoading(true);
    try {
      const data = await api<Task[]>(`/channels/${channelId}/tasks`);
      setTasks(data);
    } catch (err) {
      console.error("Failed to fetch tasks:", err);
    } finally {
      setLoading(false);
    }
  }, [channelId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createTask = useCallback(
    async (body: {
      title: string;
      description: string;
      acceptanceCriteria?: string[];
      dependsOn?: string[];
      assignee?: string;
    }) => {
      if (!channelId) return;
      const task = await apiPost<Task>(`/channels/${channelId}/tasks`, body);
      setTasks((prev) => [...prev, task]);
      return task;
    },
    [channelId],
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      body: {
        status?: Task["status"];
        assignee?: string;
        verifier?: string;
        evidence?: string;
      },
    ) => {
      if (!channelId) return;
      const updated = await apiPatch<Task>(
        `/channels/${channelId}/tasks/${taskId}`,
        body,
      );
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      return updated;
    },
    [channelId],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!channelId) return;
      await apiDelete(`/channels/${channelId}/tasks/${taskId}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    },
    [channelId],
  );

  const handleWS = useCallback(
    (wsMsg: WSMessage) => {
      if (wsMsg.type === "task_update" && wsMsg.channelId === channelId) {
        const task = wsMsg.task;
        setTasks((prev) => {
          const idx = prev.findIndex((t) => t.id === task.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = task;
            return next;
          }
          return [...prev, task];
        });
      }
    },
    [channelId],
  );

  return { tasks, loading, refresh, createTask, updateTask, deleteTask, handleWS };
}
