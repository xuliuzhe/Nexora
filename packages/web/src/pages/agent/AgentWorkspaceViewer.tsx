import { useCallback, useEffect, useState } from "react";
import { api } from "../../hooks/api";

interface WorkspaceFile {
  path: string;
  size: number;
  updatedAt: string;
}

interface Props {
  agentName: string;
}

export function AgentWorkspaceViewer({ agentName }: Props) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const fetchFiles = useCallback(async () => {
    try {
      const data = await api<WorkspaceFile[]>(`/agents/${agentName}/workspace`);
      setFiles(data);
    } catch (err) {
      console.error("Failed to fetch workspace files:", err);
    }
  }, [agentName]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  async function selectFile(path: string) {
    setLoading(true);
    setSelected(path);
    try {
      const data = await api<{ content: string }>(
        `/agents/${agentName}/workspace/${path}`,
      );
      setContent(data.content);
    } finally {
      setLoading(false);
    }
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  }

  return (
    <div className="flex h-full min-h-0">
      {/* Left: file list */}
      <div className="w-64 shrink-0 thick-border-r flex flex-col">
        <div className="thick-border-b px-4 py-3">
          <span className="text-xs font-black uppercase">WORKSPACE FILES</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          {files.map((f) => (
            <button
              key={f.path}
              onClick={() => selectFile(f.path)}
              className={`w-full text-left px-4 py-2 flex items-center justify-between gap-2 ${
                selected === f.path
                  ? "bg-black text-white"
                  : "hover:bg-black/5"
              }`}
            >
              <span className="text-xs font-medium truncate">{f.path}</span>
              <span
                className={`text-[10px] shrink-0 ${
                  selected === f.path ? "opacity-70" : "opacity-40"
                }`}
              >
                {formatSize(f.size)}
              </span>
            </button>
          ))}
          {files.length === 0 && (
            <div className="px-4 py-4 text-xs opacity-40 italic">
              No workspace files
            </div>
          )}
        </div>
      </div>

      {/* Right: viewer */}
      <div className="flex-1 flex flex-col min-w-0">
        {selected ? (
          <>
            <div className="thick-border-b px-4 py-3 shrink-0">
              <span className="text-xs font-black uppercase tracking-wider">
                {selected}
              </span>
              <span className="ml-2 text-[10px] opacity-40 font-mono">
                (read-only)
              </span>
            </div>
            {loading ? (
              <div className="flex-1 flex items-center justify-center text-xs opacity-50">
                Loading...
              </div>
            ) : (
              <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                {content}
              </pre>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs opacity-40 italic">
            Select a file to view
          </div>
        )}
      </div>
    </div>
  );
}
