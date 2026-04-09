import { useState } from "react";
import type { Message } from "@nexora/shared";
import { MessageItem, type MessageData } from "../chat/MessageItem";
import { MessageInput } from "../chat/MessageInput";

interface ThreadPanelProps {
  channelName: string;
  parentMessage: Message;
  replies: Message[];
  members: string[];
  memberDisplayNames: Record<string, string>;
  onClose: () => void;
  onSendReply: (content: string) => Promise<unknown>;
}

function toMessageData(msg: Message): MessageData {
  return {
    id: msg.id,
    author: msg.author.displayName ?? msg.author.name,
    authorType: msg.author.type,
    authorDescription: msg.author.description,
    time: new Date(msg.createdAt).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    content: msg.content,
    messageType: msg.messageType,
    threadId: msg.threadId,
  };
}

export function ThreadPanel({
  channelName,
  parentMessage,
  replies,
  members,
  memberDisplayNames,
  onClose,
  onSendReply,
}: ThreadPanelProps) {
  const [sending, setSending] = useState(false);

  async function handleSend(content: string) {
    if (sending) return;
    setSending(true);
    try {
      await onSendReply(content);
    } finally {
      setSending(false);
    }
  }

  const parentData = toMessageData(parentMessage);
  const replyData = replies.map(toMessageData);

  return (
    <aside className="w-[420px] thick-border-l bg-white flex flex-col shrink-0">
      {/* Header */}
      <div className="h-[60px] thick-border-b px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-lg">forum</span>
          <span className="font-black text-sm">Thread</span>
          <span className="opacity-50 font-medium text-sm">#{channelName}</span>
        </div>
        <button
          onClick={onClose}
          className="material-symbols-outlined text-lg thick-border p-0.5 hover:bg-surface-container-high"
        >
          close
        </button>
      </div>

      {/* Thread Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Parent Message */}
        <MessageItem message={parentData} />

        {/* Reply Separator */}
        {replies.length > 0 && (
          <div className="flex items-center gap-4 py-2">
            <div className="flex-1 h-[2px] bg-black/10" />
            <span className="text-[10px] text-gray-500 font-bold uppercase">
              {replies.length} {replies.length === 1 ? "reply" : "replies"}
            </span>
            <div className="flex-1 h-[2px] bg-black/10" />
          </div>
        )}

        {/* Replies */}
        {replyData.map((r) => (
          <MessageItem key={r.id} message={r} />
        ))}
      </div>

      {/* Thread Input */}
      <MessageInput
        channelName={`thread in #${channelName}`}
        members={members}
        memberDisplayNames={memberDisplayNames}
        onSend={(content) => handleSend(content)}
        placeholder="Reply in thread..."
        compact
      />
    </aside>
  );
}
