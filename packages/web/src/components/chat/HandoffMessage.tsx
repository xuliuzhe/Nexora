interface Props {
  from: string;
  to: string;
  reason: string;
}

export function HandoffMessage({ from, to, reason }: Props) {
  return (
    <div className="my-1 px-4 py-3 bg-blue-50 thick-border flex items-start gap-3">
      <span className="text-lg shrink-0">🔄</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-black uppercase tracking-wider text-blue-700">
            Handoff
          </span>
          <span className="text-sm font-bold">{from}</span>
          <span className="text-gray-400">→</span>
          <span className="text-sm font-bold">{to}</span>
        </div>
        {reason && (
          <p className="text-xs text-gray-600 mt-1 italic">{reason}</p>
        )}
      </div>
    </div>
  );
}
