export function SidebarHeader() {
  return (
    <>
      <div className="p-6 pb-2">
        <h1 className="text-2xl font-black text-black tracking-tighter headline-font uppercase">
          Nexora
        </h1>
        <p className="font-['Space_Grotesk'] uppercase tracking-wider text-[10px] font-bold text-black/60">
          AI Workspace
        </p>
      </div>
      <div className="px-4 mt-4">
        <button
          type="button"
          className="w-full bg-white border-2 border-black py-2 px-4 flex items-center justify-center gap-2 font-bold hover:translate-x-1 hover:translate-y-1 transition-transform active:scale-95 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
        >
          <span className="material-symbols-outlined">add</span>
          <span className="uppercase text-xs tracking-widest font-black">New Project</span>
        </button>
      </div>
    </>
  );
}
