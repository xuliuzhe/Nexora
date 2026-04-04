import { SidebarHeader } from "./SidebarHeader";
import { SidebarChannels } from "./SidebarChannels";
import { SidebarAgents } from "./SidebarAgents";
import { SidebarUserFooter } from "./SidebarUserFooter";
import { useWorkspace } from "../../stores/WorkspaceProvider";

export function Sidebar() {
  const { state } = useWorkspace();

  return (
    <aside className="flex flex-col h-screen w-64 border-r-2 border-black bg-primary-container shrink-0">
      <SidebarHeader />
      <nav className="flex-1 overflow-y-auto px-2 space-y-6 pb-8 mt-6">
        <SidebarChannels />
        {/* THREADS */}
        <SidebarSection title="Threads">
          <SidebarItem icon="forum" label="All Threads" badge="0" />
        </SidebarSection>
        <SidebarAgents />
        {/* HUMANS */}
        <SidebarSection title="Humans">
          <div className="flex items-center gap-3 px-3 py-1.5 text-black/80 text-sm font-bold">
            <div className="w-2 h-2 bg-green-500 border border-black rounded-full" />
            <span>User</span>
          </div>
        </SidebarSection>
      </nav>
      <SidebarUserFooter />
    </aside>
  );
}

export function SidebarSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="px-3 text-[10px] font-black uppercase tracking-[0.2em] text-black/40 mb-2">{title}</p>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function SidebarItem({ icon, label, badge }: { icon: string; label: string; badge?: string }) {
  return (
    <div className="flex items-center justify-between px-3 py-1.5 text-black/80 hover:bg-white/50 cursor-pointer text-sm font-bold">
      <div className="flex items-center gap-3">
        <span className="material-symbols-outlined text-lg">{icon}</span>
        <span>{label}</span>
      </div>
      {badge && (
        <span className="bg-black text-white text-[10px] px-1.5 py-0.5 font-bold">{badge}</span>
      )}
    </div>
  );
}
