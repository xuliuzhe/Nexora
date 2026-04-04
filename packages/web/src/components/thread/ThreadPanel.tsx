import { useState, type ReactNode } from "react";

interface ThreadPanelProps {
  channelName: string;
  onClose: () => void;
  onSendReply?: (content: string) => Promise<unknown>;
  children: ReactNode;
}

export function ThreadPanel({
  channelName,
  onClose,
  onSendReply,
  children,
}: ThreadPanelProps) {
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSend() {
    if (!replyText.trim() || !onSendReply) return;
    setSending(true);
    try {
      await onSendReply(replyText.trim());
      setReplyText("");
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <aside className="w-[380px] thick-border-l bg-white flex flex-col shrink-0">
      {/* Header */}
      <div className="h-[60px] thick-border-b px-4 flex items-center justify-between shrink-0">
        <span className="font-black text-sm">
          Thread —{" "}
          <span className="opacity-50 font-medium">#{channelName}</span>
        </span>
        <button
          onClick={onClose}
          className="material-symbols-outlined text-lg thick-border p-0.5 hover:bg-surface-container-high"
        >
          close
        </button>
      </div>

      {/* Thread Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">{children}</div>

      {/* Thread Input */}
      <div className="p-3 thick-border-t bg-white shrink-0">
        <div className="thick-border p-0 flex flex-col h-20">
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
            className="flex-1 px-3 py-1 text-[11px] focus:outline-none border-none placeholder:text-stone-400"
            placeholder="Message thread"
          />
          <div className="flex items-center justify-between p-1.5 bg-gray-50 border-t border-black/5">
            <button className="p-0.5 thick-border bg-white">
              <span className="material-symbols-outlined text-sm">image</span>
            </button>
            <button
              onClick={handleSend}
              disabled={!replyText.trim() || sending}
              className={`bg-send-bg thick-border px-4 py-0.5 font-black text-[10px] flex items-center gap-1 ${
                replyText.trim() ? "hover:bg-active-pink hover:text-white" : "opacity-50"
              }`}
            >
              Send
              <span className="material-symbols-outlined text-[14px]">
                send
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
