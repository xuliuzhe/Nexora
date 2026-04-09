interface ChatHeaderProps {
  channelName: string;
  memberCount: number;
  onSettings?: () => void;
  onNewThread?: () => void;
}

export function ChatHeader({ channelName, memberCount, onSettings, onNewThread }: ChatHeaderProps) {
  return (
    <header className="h-[60px] thick-border-b flex items-center px-4 bg-white z-10 shrink-0">
      <div className="flex items-center gap-3 mr-auto">
        <div className="w-8 h-8 bg-sidebar-bg thick-border flex items-center justify-center font-black">
          #
        </div>
        <span className="font-black text-lg">{channelName}</span>
        {onNewThread && (
          <button
            onClick={onNewThread}
            className="flex items-center gap-1 px-2 py-1 thick-border bg-white hover:bg-surface-container-high text-xs font-bold"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            New Thread
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button className="p-1.5 thick-border bg-white hover:bg-surface-container-high">
          <span className="material-symbols-outlined">crop_square</span>
        </button>
        <button
          onClick={onSettings}
          className="p-1.5 thick-border bg-white hover:bg-surface-container-high"
        >
          <span className="material-symbols-outlined">settings</span>
        </button>
        <button className="flex items-center gap-2 px-3 py-1.5 thick-border bg-white font-bold text-sm hover:bg-surface-container-high">
          <span className="material-symbols-outlined text-lg">group</span>
          {memberCount}
        </button>
      </div>
    </header>
  );
}
