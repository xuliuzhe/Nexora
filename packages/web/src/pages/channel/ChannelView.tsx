import { useParams, useLocation } from "react-router";
import { useEffect, useMemo } from "react";
import { useWorkspace } from "../../stores/WorkspaceProvider";
import { useChannelMessages } from "../../hooks/useChannelMessages";
import { ChannelTopBar } from "./ChannelTopBar";
import { ChannelTabs } from "./ChannelTabs";
import { MessageList } from "../../components/message/MessageList";
import { MessageInput } from "../../components/input/MessageInput";
import { TaskBoard } from "../../components/task/TaskBoard";

export function ChannelView() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { state, dispatch } = useWorkspace();

  const isTasksTab = location.pathname.endsWith("/tasks");
  const activeTab = isTasksTab ? "tasks" : "chat";

  // Find the actual channel id (handle "all" shorthand)
  const channelId = useMemo(() => {
    if (!id) return null;
    if (id === "all") {
      const allChannel = state.channels.find((ch) => ch.name === "#all");
      return allChannel?.id ?? null;
    }
    return id;
  }, [id, state.channels]);

  const channel = useMemo(
    () => state.channels.find((ch) => ch.id === channelId),
    [state.channels, channelId],
  );

  const { messages, loading, sendMessage, addMessage } = useChannelMessages(channelId);

  // Set active channel
  useEffect(() => {
    if (channelId) {
      dispatch({ type: "SET_ACTIVE_CHANNEL", channelId });
      dispatch({ type: "CLEAR_UNREAD", channelId });
    }
  }, [channelId, dispatch]);

  const handleOpenThread = (messageId: string) => {
    if (channelId) {
      dispatch({ type: "OPEN_THREAD", channelId, parentId: messageId });
    }
  };

  if (!channelId || !channel) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-400">
        Select a channel to start
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <ChannelTopBar channel={channel} />
      <ChannelTabs channelId={channelId} activeTab={activeTab} />

      {activeTab === "chat" ? (
        <>
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-32 text-zinc-400 text-sm">
                Loading messages...
              </div>
            ) : (
              <MessageList
                messages={messages}
                onOpenThread={handleOpenThread}
              />
            )}
          </div>
          <MessageInput
            onSend={async (content, asTask) => {
              await sendMessage(content, { asTask });
            }}
            placeholder={channel.type === "dm"
              ? `Message ${channel.members.find((m) => m !== "user") ?? ""}...`
              : `Message ${channel.name}...`
            }
            showTaskToggle
          />
        </>
      ) : (
        <TaskBoard channelId={channelId} />
      )}
    </div>
  );
}
