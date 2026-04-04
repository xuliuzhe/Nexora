import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar";

export function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden text-on-surface">
      <Sidebar />
      <main className="flex-1 flex flex-col h-full bg-main-bg relative min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
