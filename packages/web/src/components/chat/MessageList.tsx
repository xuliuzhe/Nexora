import { useEffect, useRef } from "react";
import { MessageItem, type MessageData } from "./MessageItem";

interface MessageListProps {
  messages: MessageData[];
  onOpenThread?: (msgId: string) => void;
}

export function MessageList({ messages, onOpenThread }: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef(0);

  // 滚动到底部
  useEffect(() => {
    if (!containerRef.current || messages.length === 0) return;

    const el = containerRef.current;
    const prevCount = prevMsgCountRef.current;
    const isNewSession = prevCount === 0; // 初次加载或切换频道
    const hasNewMessage = messages.length > prevCount;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;

    // 初次加载时立即滚动，新消息时仅在底部附近才滚动
    if (isNewSession || (hasNewMessage && isNearBottom)) {
      el.scrollTop = el.scrollHeight;
    }

    prevMsgCountRef.current = messages.length;
  }, [messages]);

  // 切换频道时重置计数（首条消息 ID 变化说明换频道了）
  const firstMsgId = messages[0]?.id;
  useEffect(() => {
    prevMsgCountRef.current = 0;
  }, [firstMsgId]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 bg-sidebar-bg thick-border mx-auto mb-6 flex items-center justify-center">
            <span
              className="material-symbols-outlined text-4xl"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              chat_bubble
            </span>
          </div>
          <h2 className="font-headline font-black text-2xl uppercase mb-3">
            No messages yet.
          </h2>
          <p className="text-sm opacity-60 mb-6">
            Start the conversation to begin collaborating.
          </p>
          <button className="bg-black text-white thick-border px-6 py-2 font-black text-xs uppercase hover:bg-white hover:text-black transition-colors">
            Say Hello 👋
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto p-6 space-y-6">
      {messages.map((msg) => (
        <MessageItem
          key={msg.id}
          message={msg}
          onOpenThread={onOpenThread}
        />
      ))}
    </div>
  );
}
