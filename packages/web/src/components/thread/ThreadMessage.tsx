import { MarkdownContent } from "../chat/MarkdownContent";

interface ThreadMessageProps {
  author: string;
  authorDesc?: string;
  time: string;
  content: string;
  avatarBg?: string;
  avatarIcon?: string;
}

export function ThreadMessage({
  author,
  authorDesc,
  time,
  content,
  avatarBg = "bg-black",
  avatarIcon,
}: ThreadMessageProps) {
  return (
    <div className="p-3 bg-white thick-border">
      <div className="flex items-start gap-2">
        <div
          className={`w-6 h-6 ${avatarBg} thick-border flex items-center justify-center shrink-0`}
        >
          {avatarIcon ? (
            <span className="material-symbols-outlined text-xs">
              {avatarIcon}
            </span>
          ) : (
            <span className="text-white text-[8px] font-black">
              {author.slice(0, 2)}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-black text-[11px]">{author}</span>
            <span className="text-[9px] opacity-40">
              {authorDesc && `${authorDesc} `}
              {time}
            </span>
          </div>
          <MarkdownContent content={content} compact />
        </div>
      </div>
    </div>
  );
}
