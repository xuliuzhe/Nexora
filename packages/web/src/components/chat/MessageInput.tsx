import { useState } from "react";

interface MessageInputProps {
  channelName: string;
  onSend: (content: string, asTask: boolean) => void;
}

export function MessageInput({ channelName, onSend }: MessageInputProps) {
  const [content, setContent] = useState("");
  const [asTask, setAsTask] = useState(false);

  function handleSend() {
    if (!content.trim()) return;
    onSend(content.trim(), asTask);
    setContent("");
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="p-4 thick-border-t bg-white shrink-0">
      <div className="thick-border p-0 flex flex-col h-28">
        <input
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          className="flex-1 px-4 py-2 text-sm focus:outline-none border-none placeholder:text-stone-400"
          placeholder={`Message #${channelName}`}
        />
        <div className="flex items-center justify-between p-2 thick-border-t bg-gray-50">
          <div className="flex gap-2">
            <button className="p-1 thick-border bg-white hover:bg-surface-container-high">
              <span className="material-symbols-outlined text-lg">image</span>
            </button>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={asTask}
                onChange={(e) => setAsTask(e.target.checked)}
                className="border-2 border-black rounded-none w-4 h-4"
              />
              As Task
            </label>
            <button
              onClick={handleSend}
              disabled={!content.trim()}
              className={`thick-border px-6 py-1 font-black text-xs flex items-center gap-2 transition-colors ${
                content.trim()
                  ? "bg-send-bg hover:bg-active-pink hover:text-white comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
                  : "bg-send-bg opacity-50 cursor-not-allowed"
              }`}
            >
              Send
              <span className="material-symbols-outlined text-sm">send</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
