import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";

interface AppLayoutProps {
  children: ReactNode;
  threadPanel?: ReactNode;
}

export function AppLayout({ children, threadPanel }: AppLayoutProps) {
  return (
    <div className="flex h-screen w-screen overflow-hidden text-on-surface">
      <Sidebar />
      <main className="flex-1 flex flex-col min-w-0 bg-surface">
        {children}
      </main>
      {threadPanel}
    </div>
  );
}
