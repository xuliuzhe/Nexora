import { useThread } from "../../hooks/useThread";
import { useWorkspace } from "../../stores/WorkspaceProvider";
import { MessageList } from "../message/MessageList";
import { useState } from "react";

export function ThreadPanel() {
  const { state, dispatch } = useWorkspace();
  const tp = state.threadPanel;
  const { messages, loading, reply } = useThread(tp?.channelId ?? null, tp?.parentId ?? null);
  const [input, setInput] = useState("");

  if (!tp) return null;

  const channel = state.channels.find((c) => c.id === tp.channelId);

  const handleReply = async () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    await reply(trimmed);
    setInput("");
  };

  return (
    <aside className="w-[420px] border-l-2 border-black bg-white flex flex-col shrink-0">
      {/* Header */}
      <div className="p-6 border-b-2 border-black flex justify-between items-center bg-surface-high">
        <div>
          <h3 className="font-headline font-black text-lg uppercase tracking-tight">Thread</h3>
          <p className="text-[10px] font-bold text-black/40 tracking-wider">
            {channel?.name ?? ""}
          </p>
        </div>
        <button
          onClick={() => dispatch({ type: "CLOSE_THREAD" })}
          className="p-1 border-2 border-black bg-white hover:bg-surface-high"
        >
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-black/40 text-sm font-bold">Loading...</div>
        ) : (
          <MessageList messages={messages} compact />
        )}
      </div>

      {/* Reply input */}
      <div className="p-4 border-t-2 border-black bg-white">
        <div className="relative">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleReply(); }}
            className="w-full border-2 border-black px-4 py-2 text-sm font-medium focus:ring-0 focus:outline-none focus:shadow-[4px_4px_0_0_var(--color-primary-fixed)]"
            placeholder="Reply to thread..."
          />
          <button
            onClick={handleReply}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-black hover:text-primary transition-colors"
          >
            <span className="material-symbols-outlined">send</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
