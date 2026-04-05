import { useCallback, useEffect, useState } from "react";
import { api, apiPut } from "../../hooks/api";

interface Props {
  agentName: string;
}

export function AgentInstructionsEditor({ agentName }: Props) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fetchInstructions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ content: string }>(
        `/agents/${agentName}/instructions`,
      );
      setContent(data.content);
      setDirty(false);
    } catch (err) {
      console.error("Failed to fetch instructions:", err);
    } finally {
      setLoading(false);
    }
  }, [agentName]);

  useEffect(() => {
    fetchInstructions();
  }, [fetchInstructions]);

  async function handleSave() {
    setSaving(true);
    try {
      await apiPut(`/agents/${agentName}/instructions`, { content });
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs opacity-50 p-8">
        Loading...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="thick-border-b px-4 py-3 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-wider">
            AGENT.md
          </span>
          {dirty && <span className="text-red-500 text-xs">●</span>}
        </div>
        <button
          onClick={handleSave}
          disabled={saving || !dirty}
          className="thick-border px-4 py-1 text-xs font-black uppercase bg-send-bg
            disabled:opacity-40 hover:bg-yellow-100"
        >
          {saving ? "SAVING..." : "SAVE"}
        </button>
      </div>

      {/* Editor */}
      <textarea
        value={content}
        onChange={(e) => {
          setContent(e.target.value);
          setDirty(true);
        }}
        className="flex-1 p-4 font-mono text-xs outline-none resize-none bg-white"
        spellCheck={false}
        placeholder="# Agent Instructions&#10;&#10;Write the AGENT.md content here..."
      />
    </div>
  );
}
