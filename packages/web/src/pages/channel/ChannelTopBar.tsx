import type { ChannelMeta } from "@nexora/shared";

interface Props { channel: ChannelMeta }

export function ChannelTopBar({ channel }: Props) {
  const isDM = channel.type === "dm";
  const name = isDM
    ? channel.members.find((m) => m !== "user") ?? channel.name
    : channel.name.replace(/^#/, "");

  return (
    <header className="flex justify-between items-center px-6 py-4 border-b-2 border-black bg-surface sticky top-0 z-10">
      <div className="font-headline font-black text-xl uppercase tracking-tight">
        {name}
      </div>
      <div className="flex items-center gap-2">
        <button className="flex items-center gap-1 bg-white border-2 border-black px-3 py-1 text-xs font-bold uppercase hover:bg-surface-high active:scale-95 transition-transform">
          <span className="material-symbols-outlined text-sm">grid_view</span>
        </button>
        <div className="flex items-center gap-1 bg-white border-2 border-black px-3 py-1 text-xs font-bold">
          <span className="material-symbols-outlined text-sm">group</span>
          <span>{channel.members.length}</span>
        </div>
      </div>
    </header>
  );
}
