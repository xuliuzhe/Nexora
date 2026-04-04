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
    <section className="p-6 bg-surface-low border-t-2 border-black">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white border-2 border-black p-1 flex items-end gap-2 focus-within:shadow-[4px_4px_0_0_var(--color-primary-fixed)] transition-all">
          <button className="p-2 hover:bg-surface-high transition-colors">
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
            className="flex-1 border-0 focus:ring-0 focus:outline-none resize-none py-2 text-sm placeholder:text-black/40 font-medium bg-transparent min-h-[44px] max-h-32"
          />
          <div className="flex items-center gap-1 p-1">
            <button className="p-2 hover:bg-surface-high transition-colors">
              <span className="material-symbols-outlined">sentiment_satisfied</span>
            </button>
            <button
              onClick={handleSend}
              disabled={!content.trim() || sending}
              className="bg-primary-container border-2 border-black px-4 py-2 flex items-center gap-2 neo-shadow disabled:opacity-40 disabled:shadow-none disabled:translate-x-0 disabled:translate-y-0"
            >
              <span className="text-xs font-black uppercase">Send</span>
              <span className="material-symbols-outlined text-sm">send</span>
            </button>
          </div>
        </div>
        <div className="mt-2 flex gap-4">
          <span className="text-[10px] font-bold uppercase text-black/40">Shift + Enter for new line</span>
        </div>
      </div>
    </section>
  );
}
