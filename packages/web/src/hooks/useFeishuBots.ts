import { useCallback, useEffect, useState } from "react";
import { api, apiPost, apiDelete } from "./api";

export interface FeishuBot {
  appId: string;
  name?: string;
}

export function useFeishuBots() {
  const [bots, setBots] = useState<FeishuBot[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<FeishuBot[]>("/feishu/bots");
      setBots(data);
    } catch (err) {
      console.error("Failed to fetch feishu bots:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addBot = async (appId: string, appSecret: string, name?: string) => {
    await apiPost("/feishu/bots", { appId, appSecret, name });
    await refresh();
  };

  const removeBot = async (appId: string) => {
    await apiDelete(`/feishu/bots/${appId}`);
    await refresh();
  };

  return { bots, loading, refresh, addBot, removeBot };
}
