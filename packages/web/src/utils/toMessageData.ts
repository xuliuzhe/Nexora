import type { MessageData } from "../components/chat/MessageItem";
import type { Message } from "../hooks/useMessages";

/** Convert backend Message to frontend MessageData */
export function toMessageData(msg: Message): MessageData {
  const raw = msg as unknown as Record<string, unknown>;
  const author = msg.author ?? (raw.sender as Message["author"]);
  const base = {
    id: msg.id,
    author: author?.displayName ?? author?.name ?? "unknown",
    authorType: author?.type,
    authorDescription: author?.description,
    time: new Date(msg.createdAt).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    content: msg.content,
    messageType: msg.messageType,
    threadId: msg.threadId,
    streaming: msg.metadata?.streaming,
  };

  if (msg.messageType === "handoff" && msg.metadata) {
    return {
      ...base,
      handoff: {
        from: msg.metadata.handoffFrom ?? msg.author.name,
        to: msg.metadata.handoffTo ?? "",
        reason: msg.metadata.handoffReason ?? "",
      },
    };
  }

  return base;
}
