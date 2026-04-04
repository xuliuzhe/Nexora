import { useCallback, useEffect, useState } from "react";
import { api, apiDelete, apiPut } from "../../hooks/api";

interface MemoryFile {
  filename: string;
  size: number;
  updatedAt: string;
}

interface Props {
  agentName: string;
  memoryScope: string;
}

export function AgentMemoryManager({ agentName, memoryScope }: Props) {
  const [files, setFiles] = useState<MemoryFile[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fetchFiles = useCallback(async () => {
    try {
      const data = await api<MemoryFile[]>(`/agents/${agentName}/memory`);
      setFiles(data);
    } catch (err) {
      console.error("Failed to fetch memory files:", err);
    }
  }, [agentName]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  async function selectFile(filename: string) {
    setLoading(true);
    setSelected(filename);
    setDirty(false);
    try {
      const data = await api<{ content: string }>(
        `/agents/${agentName}/memory/${filename}`,
      );
      setContent(data.content);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!selected) return;
    setSaving(true);
    try {
      await apiPut(`/agents/${agentName}/memory/${selected}`, { content });
      setDirty(false);
      await fetchFiles();
    } finally {
      setSaving(false);
    }
  }

  async function handleNewFile() {
    const filename = prompt("新文件名 (e.g. notes.md):");
    if (!filename?.trim()) return;
    const name = filename.trim();
    await apiPut(`/agents/${agentName}/memory/${name}`, { content: "" });
    await fetchFiles();
    await selectFile(name);
  }

  async function handleDelete() {
    if (!selected) return;
    if (!confirm(`确认删除 "${selected}"？`)) return;
    await apiDelete(`/agents/${agentName}/memory/${selected}`);
    setSelected(null);
    setContent("");
    await fetchFiles();
  }

  return (
    <div className="flex h-full min-h-0">
      {/* Left: file list */}
      <div className="w-56 shrink-0 thick-border-r flex flex-col">
        <div className="thick-border-b px-4 py-3 flex justify-between items-center">
          <span className="text-xs font-black uppercase">
            MEMORY FILES
          </span>
          <button
            onClick={handleNewFile}
            className="thick-border px-2 py-0.5 text-xs font-black hover:bg-black/5"
            title="New file"
          >
            +
          </button>
        </div>
        <div className="text-[10px] px-4 py-2 opacity-50 border-b border-black/10">
          scope: {memoryScope}
        </div>
        <div className="flex-1 overflow-y-auto">
          {files.map((f) => (
            <button
              key={f.filename}
              onClick={() => selectFile(f.filename)}
              className={`w-full text-left px-4 py-2 text-xs font-medium truncate flex items-center gap-2 ${
                selected === f.filename
                  ? "bg-black text-white"
                  : "hover:bg-black/5"
              }`}
            >
              {f.filename === "MEMORY.md" && (
                <span className="text-[8px] font-black shrink-0">★</span>
              )}
              <span className="truncate">{f.filename}</span>
            </button>
          ))}
          {files.length === 0 && (
            <div className="px-4 py-4 text-xs opacity-40 italic">
              No memory files
            </div>
          )}
        </div>
      </div>

      {/* Right: editor */}
      <div className="flex-1 flex flex-col min-w-0">
        {selected ? (
          <>
            <div className="thick-border-b px-4 py-3 flex justify-between items-center shrink-0">
              <span className="text-xs font-black uppercase tracking-wider">
                {selected}
                {dirty && <span className="text-red-500 ml-2">●</span>}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={handleSave}
                  disabled={saving || !dirty}
                  className="thick-border px-4 py-1 text-xs font-black uppercase bg-send-bg disabled:opacity-40 hover:bg-yellow-100"
                >
                  {saving ? "SAVING..." : "SAVE"}
                </button>
                <button
                  onClick={handleDelete}
                  className="thick-border px-3 py-1 text-xs font-black uppercase bg-red-100 hover:bg-red-200"
                >
                  DEL
                </button>
              </div>
            </div>
            {loading ? (
              <div className="flex-1 flex items-center justify-center text-xs opacity-50">
                Loading...
              </div>
            ) : (
              <textarea
                value={content}
                onChange={(e) => { setContent(e.target.value); setDirty(true); }}
                className="flex-1 p-4 font-mono text-xs outline-none resize-none bg-white"
                spellCheck={false}
              />
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs opacity-40 italic">
            Select a file to edit
          </div>
        )}
      </div>
    </div>
  );
}
