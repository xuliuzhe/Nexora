import { HandoffMessage } from "./HandoffMessage";
import { MarkdownContent } from "./MarkdownContent";
import { SummaryMessage } from "./SummaryMessage";

export interface MessageData {
  id: string;
  author: string;
  authorType?: "user" | "agent" | "system";
  authorRole?: string;
  avatar?: string;
  time: string;
  content: string;
  messageType?: "text" | "handoff" | "summary" | "system";
  codeBlock?: { language: string; code: string };
  table?: { headers: string[]; rows: string[][] };
  listItems?: string[];
  handoff?: { from: string; to: string; reason: string };
  threadId?: string;
  onOpenThread?: () => void;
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
  const roleBadgeColor =
    message.authorRole === "ENGINEER"
      ? "bg-tertiary-container"
      : message.authorRole === "PRODUCT"
        ? "bg-primary-container"
        : "bg-surface-container-high";

  return (
    <div className="p-4 bg-white thick-border space-y-3">
      {/* Author Header */}
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 bg-black shrink-0 overflow-hidden">
          {message.avatar ? (
            <img
              src={message.avatar}
              alt={message.author}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white text-[10px] font-black">
              {message.author.slice(0, 2)}
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-black text-sm uppercase">
              {message.author}
            </span>
            {message.authorRole && (
              <span
                className={`text-[10px] px-2 border border-black font-bold ${roleBadgeColor}`}
              >
                {message.authorRole}
              </span>
            )}
            <span className="text-xs text-on-surface-variant font-bold">
              {message.time}
            </span>
          </div>
          <MarkdownContent content={message.content} />
        </div>
      </div>

      {/* Code Block */}
      {message.codeBlock && (
        <div className="bg-code-bg text-white p-3 font-mono text-[11px] leading-relaxed thick-border relative group">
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
        <div className="overflow-hidden thick-border">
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
                <tr key={i} className="border-b-2 border-black last:border-b-0 bg-white">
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
        <div className="text-[12px] space-y-1 pl-11">
          <ul className="list-disc list-inside pl-2 space-y-1">
            {message.listItems.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Thread Reply Button */}
      {onOpenThread && (
        <div className="flex items-center gap-3 pt-1">
          <button
            onClick={() => onOpenThread(message.id)}
            className="flex items-center gap-1 text-[11px] font-bold text-on-surface-variant hover:text-black"
          >
            <span className="material-symbols-outlined text-sm">forum</span>
            Reply
          </button>
        </div>
      )}
    </div>
  );
}
