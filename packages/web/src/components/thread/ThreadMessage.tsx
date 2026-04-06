import { MarkdownContent } from "../chat/MarkdownContent";

interface ThreadMessageProps {
  author: string;
  authorType?: "user" | "agent" | "system";
  authorDesc?: string;
  time: string;
  content: string;
}

export function ThreadMessage({
  author,
  authorType,
  authorDesc,
  time,
  content,
}: ThreadMessageProps) {
  const isAgent = authorType === "agent";
  const isUser = authorType === "user";

  const cardClass = isAgent
    ? "bg-msg-bg hover:bg-msg-bg-hover thick-border comic-shadow border-l-[4px] border-l-sidebar-bg transition-colors"
    : isUser
      ? "bg-msg-user-bg hover:bg-msg-user-bg-hover thick-border transition-colors"
      : "bg-msg-bg hover:bg-msg-bg-hover thick-border transition-colors";

  const avatarClass = isAgent
    ? "bg-sidebar-bg"
    : isUser
      ? "bg-active-pink"
      : "bg-black";

  return (
    <div className={`p-3 ${cardClass}`}>
      <div className="flex items-center gap-2 mb-1.5">
        <div
          className={`w-6 h-6 ${avatarClass} thick-border flex items-center justify-center shrink-0`}
        >
          <span
            className={`text-[8px] font-black ${isUser ? "text-white" : "text-black"}`}
          >
            {author.slice(0, 2)}
          </span>
        </div>
        <span className="font-headline font-black text-[11px] uppercase tracking-tight">
          {author}
        </span>
        {authorDesc && (
          <span className="text-[9px] opacity-40 truncate">{authorDesc}</span>
        )}
        <span className="text-[9px] opacity-40 ml-auto shrink-0">{time}</span>
      </div>
      <div className="pl-8">
        <MarkdownContent content={content} compact />
      </div>
    </div>
  );
}
