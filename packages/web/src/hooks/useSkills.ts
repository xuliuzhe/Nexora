import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export interface SkillIndexEntry {
  name: string;
  description: string;
  category: string;
  tags: string[];
}

export interface SkillFull extends SkillIndexEntry {
  version?: string;
  path: string;
  content: string;
  references: string[];
}

export function useSkills() {
  const [skills, setSkills] = useState<SkillIndexEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ skills: SkillIndexEntry[] }>("/skills");
      setSkills(data.skills);
    } catch (err) {
      console.error("Failed to fetch skills:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { skills, loading, refresh };
}

export async function getSkillDetail(name: string): Promise<SkillFull | null> {
  try {
    return await api<SkillFull>(`/skills/${name}`);
  } catch {
    return null;
  }
}
