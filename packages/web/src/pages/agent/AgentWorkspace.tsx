import { useState, useEffect } from "react";

interface AgentWorkspaceProps {
  agentName: string;
}

export function AgentWorkspace({ agentName }: AgentWorkspaceProps) {
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(`/api/agents/${agentName}/workspace`)
      .then((r) => r.json())
      .then((data) => setFiles(Array.isArray(data) ? data : []))
      .catch(() => setFiles([]));
  }, [agentName]);

  useEffect(() => {
    if (!selectedFile) {
      setContent("");
      return;
    }
    setLoading(true);
    fetch(`/api/agents/${agentName}/workspace/${selectedFile}`)
      .then((r) => r.json())
      .then((data) => setContent(data.content ?? ""))
      .catch(() => setContent("Failed to load file"))
      .finally(() => setLoading(false));
  }, [agentName, selectedFile]);

  return (
    <div className="flex h-full">
      <div className="w-56 border-r-2 border-black overflow-y-auto p-3">
        <h3 className="text-xs font-semibold uppercase text-black/40 mb-2">Memory Files</h3>
        {files.length === 0 ? (
          <p className="text-xs text-black/40">No files</p>
        ) : (
          <ul className="space-y-0.5">
            {files.map((f) => (
              <li key={f}>
                <button
                  onClick={() => setSelectedFile(f)}
                  className={`w-full text-left px-2 py-1 text-xs truncate transition-colors ${
                    selectedFile === f
                      ? "bg-primary-container/20 font-medium"
                      : "hover:bg-surface-high"
                  }`}
                >
                  {f}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {selectedFile ? (
          loading ? (
            <div className="text-sm text-black/40">Loading...</div>
          ) : (
            <pre className="text-sm font-mono whitespace-pre-wrap leading-relaxed">{content}</pre>
          )
        ) : (
          <div className="flex items-center justify-center h-full text-black/40 text-sm">
            Select a file to preview
          </div>
        )}
      </div>
    </div>
  );
}
