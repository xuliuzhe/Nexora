import { useState, useRef, useCallback } from "react";

interface Props {
  onSend: (content: string, asTask?: boolean) => Promise<void>;
  placeholder?: string;
  showTaskToggle?: boolean;
}

export function MessageInput({ onSend, placeholder = "Type a message...", showTaskToggle }: Props) {
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  const handleSend = useCallback(async () => {
    const trimmed = content.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSend(trimmed);
      setContent("");
      if (ref.current) ref.current.style.height = "auto";
    } finally {
      setSending(false);
    }
  }, [content, sending, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const autoGrow = () => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 160) + "px"; }
  };

  return (
    <section className="p-6 bg-surface-container-low border-t-2 border-black">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white border-2 border-black p-1 flex items-end gap-2 group focus-within:ring-4 ring-primary-container/30 transition-all">
          <button className="p-2 hover:bg-zinc-100 transition-colors">
            <span className="material-symbols-outlined">add_circle</span>
          </button>
          <textarea
            ref={ref}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={autoGrow}
            placeholder={placeholder}
            rows={1}
            className="flex-1 border-0 focus:ring-0 focus:outline-none resize-none py-2 text-sm placeholder:text-zinc-400 font-medium bg-transparent min-h-[44px] max-h-32"
          />
          <div className="flex items-center gap-1 p-1">
            <button className="p-2 hover:bg-zinc-100 transition-colors">
              <span className="material-symbols-outlined">sentiment_satisfied</span>
            </button>
            <button
              onClick={handleSend}
              disabled={!content.trim() || sending}
              className="bg-primary-container border-2 border-black px-4 py-2 flex items-center gap-2 hover:translate-x-[-2px] hover:translate-y-[-2px] transition-transform shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] disabled:opacity-40 disabled:shadow-none disabled:translate-x-0 disabled:translate-y-0"
            >
              <span className="text-xs font-black uppercase">Send</span>
              <span className="material-symbols-outlined text-sm">send</span>
            </button>
          </div>
        </div>
        <div className="mt-2 flex gap-4">
          <span className="text-[10px] font-bold uppercase text-zinc-400">Shift + Enter for new line</span>
        </div>
      </div>
    </section>
  );
}
