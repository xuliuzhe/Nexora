import { useState } from "react";

interface CreateThreadModalProps {
  channelName: string;
  members: string[];
  memberDisplayNames: Record<string, string>;
  onClose: () => void;
  onSubmit: (content: string) => Promise<void>;
}

export function CreateThreadModal({
  channelName,
  members,
  memberDisplayNames,
  onClose,
  onSubmit,
}: CreateThreadModalProps) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    if (!content.trim()) return;
    setLoading(true);
    try {
      await onSubmit(content.trim());
      onClose();
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && e.metaKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="w-full max-w-lg bg-white thick-border comic-shadow flex flex-col">
        {/* Header */}
        <div className="thick-border-b px-6 py-4 flex justify-between items-center">
          <div>
            <h2 className="text-xl font-black uppercase tracking-tight">NEW THREAD</h2>
            <p className="text-xs opacity-50">in #{channelName}</p>
          </div>
          <button onClick={onClose} className="thick-border p-1 hover:bg-red-100">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase">START THREAD WITH A MESSAGE</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full thick-border p-3 font-medium placeholder:opacity-30 focus:border-4 outline-none resize-none"
              placeholder={`Type @ to mention agents: ${members.map((m) => memberDisplayNames[m] ?? m).join(", ")}`}
              rows={4}
              autoFocus
            />
            <p className="text-[10px] opacity-40">Tip: Use @agent to mention and trigger agent responses</p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 pt-0 flex justify-between items-center">
          <span className="text-[10px] opacity-40">Cmd+Enter to submit</span>
          <button
            onClick={handleSubmit}
            disabled={loading || !content.trim()}
            className="thick-border px-8 py-3 font-black uppercase tracking-wider text-sm bg-send-bg comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "CREATING..." : "START THREAD"}
          </button>
        </div>
      </div>
    </div>
  );
}
