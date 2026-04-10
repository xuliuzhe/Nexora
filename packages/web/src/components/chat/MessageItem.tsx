import { HandoffMessage } from "./HandoffMessage";
import { MarkdownContent } from "./MarkdownContent";
import { SummaryMessage } from "./SummaryMessage";

export interface MessageData {
  id: string;
  author: string;
  authorType?: "user" | "agent" | "system";
  authorRole?: string;
  authorDescription?: string;
  avatar?: string;
  time: string;
  content: string;
  messageType?: "text" | "handoff" | "summary" | "system" | "delegate" | "delegate_result";
  codeBlock?: { language: string; code: string };
  table?: { headers: string[]; rows: string[][] };
  listItems?: string[];
  handoff?: { from: string; to: string; reason: string };
  threadId?: string;
  onOpenThread?: () => void;
  streaming?: boolean;
}

interface MessageItemProps {
  message: MessageData;
  onOpenThread?: (msgId: string) => void;
}

export function MessageItem({ message, onOpenThread }: MessageItemProps) {
  const mType = message.messageType ?? "text";

  // System message: centered gray italic
  if (mType === "system") {
    return (
      <div className="py-2 text-center text-xs italic text-gray-400">
        {message.content}
      </div>
    );
  }

  // Handoff message
  if (mType === "handoff" && message.handoff) {
    return (
      <HandoffMessage
        from={message.handoff.from}
        to={message.handoff.to}
        reason={message.handoff.reason}
      />
    );
  }

  // Summary message
  if (mType === "summary") {
    return (
      <SummaryMessage
        author={message.author}
        content={message.content}
        threadId={message.threadId ?? ""}
        onOpenThread={() => onOpenThread?.(message.id)}
      />
    );
  }

  // Text message (default)
  const isAgent = message.authorType === "agent";
  const isUser = message.authorType === "user";

  const cardClass = isAgent
    ? "bg-msg-bg hover:bg-msg-bg-hover thick-border comic-shadow border-l-[5px] border-l-sidebar-bg transition-colors"
    : isUser
      ? "bg-msg-user-bg hover:bg-msg-user-bg-hover thick-border transition-colors"
      : "bg-msg-bg hover:bg-msg-bg-hover thick-border transition-colors";

  return (
    <div className={`p-4 space-y-2 ${cardClass}`}>
      {/* Author Header */}
      <div className="flex items-center gap-2.5">
        <div
          className={`w-7 h-7 shrink-0 overflow-hidden thick-border ${
            isAgent ? "bg-sidebar-bg" : isUser ? "bg-active-pink" : "bg-black"
          }`}
        >
          {message.avatar ? (
            <img
              src={message.avatar}
              alt={message.author}
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              className={`w-full h-full flex items-center justify-center text-[10px] font-black ${
                isUser ? "text-white" : "text-black"
              }`}
            >
              {message.author.slice(0, 2)}
            </div>
          )}
        </div>
        <span className="font-headline font-black text-sm uppercase tracking-tight">
          {message.author}
        </span>
        {message.authorDescription && (
          <span className="text-[10px] opacity-50 font-bold truncate">
            {message.authorDescription}
          </span>
        )}
        {message.streaming && (
          <span className="inline-flex items-center gap-1 text-[10px] text-active-pink font-bold">
            <span className="animate-pulse">●</span>
            正在输入...
          </span>
        )}
        <span className="text-[10px] opacity-40 font-bold ml-auto shrink-0">
          {message.time}
        </span>
      </div>

      {/* Content */}
      <div className="pl-[38px]">
        {message.content ? (
          <>
            <MarkdownContent content={message.content} />
            {message.streaming && (
              <span className="inline-block w-1.5 h-4 bg-active-pink animate-pulse ml-0.5 align-middle" />
            )}
          </>
        ) : message.streaming ? (
          <span className="text-gray-400 animate-pulse">思考中...</span>
        ) : null}
      </div>

      {/* Code Block */}
      {message.codeBlock && (
        <div className="ml-[38px] bg-code-bg text-white p-3 font-mono text-[11px] leading-relaxed thick-border relative group">
          <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button className="bg-zinc-800 border border-zinc-700 px-2 py-1 text-[9px] uppercase font-bold text-white">
              Copy
            </button>
          </div>
          <div className="text-zinc-500 mb-2">// {message.codeBlock.language}</div>
          <pre className="whitespace-pre-wrap">{message.codeBlock.code}</pre>
        </div>
      )}

      {/* Data Table */}
      {message.table && (
        <div className="ml-[38px] overflow-hidden thick-border">
          <table className="w-full text-xs font-bold">
            <thead>
              <tr className="bg-cyan-accent border-b-2 border-black">
                {message.table.headers.map((h) => (
                  <th key={h} className="p-2 text-left thick-border-r last:border-r-0">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {message.table.rows.map((row, i) => (
                <tr
                  key={i}
                  className="border-b-2 border-black last:border-b-0 bg-white hover:bg-highlight-yellow/50 transition-colors"
                >
                  {row.map((cell, j) => (
                    <td key={j} className="p-2 thick-border-r last:border-r-0">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* List Items */}
      {message.listItems && (
        <div className="text-[12px] space-y-1 pl-[38px]">
          <ul className="list-disc list-inside pl-2 space-y-1">
            {message.listItems.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Thread Reply Button */}
      {onOpenThread && (
        <div className="flex items-center gap-3 pl-[38px] pt-1">
          <button
            onClick={() => onOpenThread(message.id)}
            className="flex items-center gap-1 text-[11px] font-bold opacity-40 hover:opacity-100 transition-opacity"
          >
            <span className="material-symbols-outlined text-sm">forum</span>
            Reply
          </button>
        </div>
      )}
    </div>
  );
}
