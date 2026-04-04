import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export interface ChannelMeta {
  id: string;
  name: string;
  type: "channel" | "dm";
  description?: string;
  members: string[];
  createdAt: string;
}

export function useChannels() {
  const [channels, setChannels] = useState<ChannelMeta[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<ChannelMeta[]>("/channels");
      setChannels(data);
    } catch (err) {
      console.error("Failed to fetch channels:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { channels, loading, refresh };
}
