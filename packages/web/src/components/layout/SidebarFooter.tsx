export function SidebarFooter() {
  return (
    <div className="p-3 thick-border-t">
      <div className="bg-white thick-border p-2 flex items-center gap-3">
        <div className="w-8 h-8 bg-black shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-black text-xs truncate">OwenXu</p>
          <p className="text-[10px] opacity-60 truncate">xlz669233@163.com</p>
        </div>
        <span className="material-symbols-outlined text-lg cursor-pointer hover:opacity-70">
          settings
        </span>
      </div>
    </div>
  );
}
