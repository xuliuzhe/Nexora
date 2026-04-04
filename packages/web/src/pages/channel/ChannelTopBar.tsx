import type { ChannelMeta } from "@nexora/shared";

interface Props { channel: ChannelMeta }

export function ChannelTopBar({ channel }: Props) {
  const isDM = channel.type === "dm";
  const name = isDM
    ? channel.members.find((m) => m !== "user") ?? channel.name
    : channel.name.replace(/^#/, "");

  return (
    <header className="flex justify-between items-center px-6 py-4 w-full border-b-2 border-black bg-surface-bright sticky top-0 z-10">
      <div className="flex items-center gap-4">
        <div className="headline-font font-black text-xl uppercase tracking-tight">{name}</div>
        <div className="flex items-center gap-3 ml-6">
          <button className="text-sm font-medium text-black border-b-2 border-primary-container pb-1">
            Threads
          </button>
          <button className="text-sm font-medium text-zinc-500 hover:text-black">Mentions</button>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <button className="flex items-center gap-1 bg-white border-2 border-black px-3 py-1 text-xs font-bold uppercase hover:bg-zinc-100 transition-transform active:scale-95">
          <span className="material-symbols-outlined text-sm">grid_view</span>
        </button>
        <div className="h-8 w-8 bg-zinc-200 border-2 border-black overflow-hidden flex items-center justify-center font-black text-xs">
          U
        </div>
      </div>
    </header>
  );
}
