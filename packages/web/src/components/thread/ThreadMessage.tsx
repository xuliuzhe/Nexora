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
        <p className="text-[11px] mt-0.5">{content}</p>
      </div>
    </div>
  );
}
