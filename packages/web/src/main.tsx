import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router";
import { Layout } from "./components/Layout";
import { ChatPage } from "./pages/chat/ChatPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { TracesPage } from "./pages/traces/TracesPage";
import { WorkflowsPage } from "./pages/workflows/WorkflowsPage";
import { ProposalsPage } from "./pages/proposals/ProposalsPage";
import { CostPage } from "./pages/cost/CostPage";

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/traces" element={<TracesPage />} />
          <Route path="/workflows" element={<WorkflowsPage />} />
          <Route path="/proposals" element={<ProposalsPage />} />
          <Route path="/cost" element={<CostPage />} />
          <Route path="/" element={<Navigate to="/chat" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
