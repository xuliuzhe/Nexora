import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export interface AgentPresetSummary {
  id: string;
  name: string;
  description: string;
  emoji: string;
  color: string;
  vibe: string;
  category: string;
}

export interface AgentPresetFull extends AgentPresetSummary {
  systemPrompt: string;
}

interface PresetsResponse {
  total: number;
  filtered: number;
  categories: string[];
  presets: AgentPresetSummary[];
}

export function useAgentPresets(query?: string, category?: string) {
  const [presets, setPresets] = useState<AgentPresetSummary[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (category) params.set("category", category);
      const qs = params.toString();
      const url = `/presets/agents${qs ? `?${qs}` : ""}`;
      const data = await api<PresetsResponse>(url);
      setPresets(data.presets);
      setCategories(data.categories);
      setTotal(data.total);
    } catch (err) {
      console.error("Failed to fetch presets:", err);
    } finally {
      setLoading(false);
    }
  }, [query, category]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { presets, categories, total, loading, refresh };
}

export async function getPresetDetail(id: string): Promise<AgentPresetFull | null> {
  try {
    return await api<AgentPresetFull>(`/presets/agents/${id}`);
  } catch {
    return null;
  }
}
