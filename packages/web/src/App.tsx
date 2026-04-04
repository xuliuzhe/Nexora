import { Route, Routes } from "react-router";
import { AppLayout } from "./components/layout/AppLayout";
import { ChannelPage } from "./pages/ChannelPage";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<ChannelPage />} />
        <Route path="channel/:channelId" element={<ChannelPage />} />
      </Route>
    </Routes>
  );
}
