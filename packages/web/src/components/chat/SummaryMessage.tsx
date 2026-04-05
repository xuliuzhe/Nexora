import { MarkdownContent } from "./MarkdownContent";

interface Props {
  author: string;
  content: string;
  threadId: string;
  onOpenThread: () => void;
}

export function SummaryMessage({ author, content, onOpenThread }: Props) {
  return (
    <div className="my-1 px-4 py-3 bg-green-50 thick-border flex items-start gap-3">
      <span className="text-lg shrink-0">📋</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-black uppercase tracking-wider text-green-700">
            Summary
          </span>
          <span className="text-sm font-bold">{author}</span>
        </div>
        <MarkdownContent content={content} />
      </div>
      <button
        onClick={onOpenThread}
        className="shrink-0 text-xs font-bold text-green-700 underline hover:no-underline"
      >
        查看详情 →
      </button>
    </div>
  );
}
