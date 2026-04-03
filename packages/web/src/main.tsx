import { createRoot } from "react-dom/client";
import { Layout } from "./components/Layout";
import { ChatPage } from "./pages/chat/ChatPage";

function App() {
  return (
    <Layout>
      <ChatPage />
    </Layout>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
