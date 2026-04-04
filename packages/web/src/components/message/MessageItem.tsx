import type { ChannelMessage } from "@nexora/shared";
import { MessageAvatar } from "./MessageAvatar";
import { MarkdownRenderer } from "../markdown/MarkdownRenderer";
import { useWorkspace } from "../../stores/WorkspaceProvider";

interface Props {
  message: ChannelMessage;
  compact?: boolean;
  grouped?: boolean;
  onOpenThread?: (id: string) => void;
}

export function MessageItem({ message, compact, grouped, onOpenThread }: Props) {
  const { state } = useWorkspace();
  const isAgent = message.sender.type === "agent";
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const agentInfo = isAgent ? state.agents.find((a) => a.name === message.sender.name) : null;

  if (grouped) {
    return (
      <div className="msg-row flex px-6 transition-colors">
        <div className="w-10 shrink-0 flex items-start justify-center pt-0.5">
          <span className="msg-time-hidden text-[10px] text-zinc-400 opacity-0 transition-opacity select-none">{time}</span>
        </div>
        <div className="flex-1 min-w-0 pl-4 py-[1px]">
          <div className="msg-md"><MarkdownRenderer content={message.content} /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="msg-row flex gap-4 px-6 pt-4 pb-1 transition-colors">
      <MessageAvatar sender={message.sender} />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <span className="font-black text-sm uppercase">{message.sender.name}</span>
          {agentInfo && (
            <span className="text-[11px] text-black/40 font-medium truncate max-w-[200px]">
              {agentInfo.description}
            </span>
          )}
          <span className="text-[10px] text-zinc-400 ml-auto shrink-0">{time}</span>
        </div>
        <div className="msg-md"><MarkdownRenderer content={message.content} /></div>
        {!compact && (message.replyCount ?? 0) > 0 && onOpenThread && (
          <button
            onClick={() => onOpenThread(message.id)}
            className="text-[11px] font-bold text-primary uppercase tracking-wide hover:underline mt-1"
          >
            {message.replyCount} replies →
          </button>
        )}
      </div>
    </div>
  );
}
