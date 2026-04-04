interface Props {
  sender: { type: "user" | "agent"; name: string };
}

const COLORS: Record<string, string> = {
  "code-assistant": "bg-emerald-200",
  router: "bg-sky-200",
  "workflow-manager": "bg-purple-200",
  reviewer: "bg-orange-200",
  planner: "bg-pink-200",
};

export function MessageAvatar({ sender }: Props) {
  if (sender.type === "user") {
    return (
      <div className="w-10 h-10 bg-zinc-200 border-2 border-black shrink-0 flex items-center justify-center font-black text-sm">
        U
      </div>
    );
  }
  const bg = COLORS[sender.name] ?? "bg-surface-highest";
  return (
    <div className={`w-10 h-10 ${bg} border-2 border-black shrink-0 flex items-center justify-center font-black text-xs uppercase`}>
      {sender.name.slice(0, 2)}
    </div>
  );
}
