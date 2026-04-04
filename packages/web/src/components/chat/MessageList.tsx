import { MessageItem, type MessageData } from "./MessageItem";

interface MessageListProps {
  messages: MessageData[];
  onOpenThread?: (msgId: string) => void;
}

export function MessageList({ messages, onOpenThread }: MessageListProps) {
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
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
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
