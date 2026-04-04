import type { ChannelMessage } from "@nexora/shared";
import { MessageItem } from "./MessageItem";
import { useRef, useEffect } from "react";

interface Props {
  messages: ChannelMessage[];
  compact?: boolean;
  onOpenThread?: (id: string) => void;
}

export function MessageList({ messages, compact, onOpenThread }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  if (messages.length === 0) {
    return (
      <section className="flex-1 overflow-y-auto p-12 flex flex-col items-center justify-center text-center">
        <div className="max-w-md">
          <div className="w-24 h-24 bg-primary-container border-4 border-black mx-auto mb-6 flex items-center justify-center">
            <span className="material-symbols-outlined text-5xl" style={{ fontVariationSettings: "'FILL' 1" }}>chat_bubble</span>
          </div>
          <h2 className="headline-font text-3xl font-black uppercase mb-4 leading-tight">No messages yet.</h2>
          <p className="text-zinc-600 font-medium mb-8">Start the conversation...</p>
          <button className="bg-black text-white border-2 border-black px-8 py-3 text-sm font-bold uppercase tracking-widest hover:bg-zinc-800 transition-all flex items-center gap-2 mx-auto">
            Say Hello <span className="material-symbols-outlined">waving_hand</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="py-4">
      {messages.map((msg, i) => {
        const prev = i > 0 ? messages[i - 1] : null;
        const grouped = prev
          && prev.sender.name === msg.sender.name
          && prev.sender.type === msg.sender.type
          && new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 300_000;
        return (
          <MessageItem
            key={msg.id}
            message={msg}
            compact={compact}
            grouped={!!grouped}
            onOpenThread={onOpenThread}
          />
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
