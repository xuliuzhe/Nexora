import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useApp } from "../App";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageInput } from "../components/chat/MessageInput";
import { MessageList } from "../components/chat/MessageList";
import { type MessageData } from "../components/chat/MessageItem";
import { ChannelSettingsModal } from "../components/modals/ChannelSettingsModal";
import { CreateThreadModal } from "../components/modals/CreateThreadModal";
import { TaskBar } from "../components/task/TaskBar";
import { TaskPanel } from "../components/task/TaskPanel";
import { ThreadPanel } from "../components/thread/ThreadPanel";
import { useMessages } from "../hooks/useMessages";
import { useThread } from "../hooks/useThread";
import { useTasks } from "../hooks/useTasks";
import { toMessageData } from "../utils/toMessageData";

export function ChannelPage() {
  const { channelId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { channels, agents, onWS, refreshChannels, markChannelAsRead } = useApp();

  // Resolve the active channel
  const activeChannel =
    channels.find((c) => c.id === channelId) ?? channels[0];
  const activeId = activeChannel?.id;

  const [showSettings, setShowSettings] = useState(false);
  const [showCreateThread, setShowCreateThread] = useState(false);

  // Redirect to first channel if no channelId param
  useEffect(() => {
    if (!channelId && activeChannel) {
      navigate(`/channel/${activeChannel.id}`, { replace: true });
    }
  }, [channelId, activeChannel, navigate]);

  // Mark channel as read when entering
  useEffect(() => {
    if (activeId) {
      markChannelAsRead(activeId);
    }
  }, [activeId, markChannelAsRead]);

  // Messages
  const {
    messages: rawMessages,
    loading: msgsLoading,
    sendMessage,
    handleWS: msgWS,
  } = useMessages(activeId);

  // Tasks
  const {
    tasks,
    handleWS: tasksWS,
  } = useTasks(activeId);

  const [selectedTaskId, setSelectedTaskId] = useState<string | undefined>();
  const selectedTask = tasks.find((t) => t.id === selectedTaskId);

  // Thread
  const [threadParentId, setThreadParentId] = useState<string>();
  const threadParent = rawMessages.find((m) => m.id === threadParentId);

  // Open thread from URL query param (e.g. ?thread=xxx)
  useEffect(() => {
    const threadFromUrl = searchParams.get("thread");
    if (threadFromUrl && threadFromUrl !== threadParentId) {
      setThreadParentId(threadFromUrl);
    }
  }, [searchParams, threadParentId]);

  const {
    replies,
    sendReply,
    handleWS: threadWS,
  } = useThread(activeId, threadParentId);

  // Route WS events
  useEffect(() => {
    const unsub1 = onWS(msgWS);
    const unsub2 = onWS(threadWS);
    const unsub3 = onWS(tasksWS);
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [onWS, msgWS, threadWS, tasksWS]);

  const handleSend = useCallback(
    async (content: string, asTask: boolean) => {
      await sendMessage(content, asTask);
    },
    [sendMessage],
  );

  const messages: MessageData[] = rawMessages.map(toMessageData);

  const handleOpenThread = useCallback((msgId: string) => {
    setThreadParentId(msgId);
    setSearchParams({ thread: msgId });
  }, [setSearchParams]);

  const handleCloseThread = useCallback(() => {
    setThreadParentId(undefined);
    setSearchParams({});
  }, [setSearchParams]);

  // Create new thread: send a message, then open it as thread parent
  const handleCreateThread = useCallback(
    async (content: string) => {
      const msg = await sendMessage(content, false);
      if (msg?.id) {
        setThreadParentId(msg.id);
        setSearchParams({ thread: msg.id });
      }
    },
    [sendMessage, setSearchParams],
  );

  if (!activeChannel) {
    return (
      <div className="flex-1 flex items-center justify-center text-on-surface-variant">
        加载中...
      </div>
    );
  }

  return (
    <>
      <ChatHeader
        channelName={activeChannel.name}
        memberCount={activeChannel.members.length}
        onSettings={() => setShowSettings(true)}
        onNewThread={() => setShowCreateThread(true)}
      />
      <TaskBar tasks={tasks} onSelectTask={setSelectedTaskId} />
      <div className="flex-1 flex overflow-hidden">
        {/* Message Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {msgsLoading ? (
            <div className="flex-1 flex items-center justify-center text-on-surface-variant">
              加载消息...
            </div>
          ) : (
            <MessageList
              messages={messages}
              onOpenThread={handleOpenThread}
            />
          )}
          <MessageInput
            channelName={activeChannel.name}
            members={activeChannel.members.filter((m) => m !== "user")}
            memberDisplayNames={Object.fromEntries(agents.map((a) => [a.dirName, a.displayName ?? a.name]))}
            onSend={handleSend}
          />
        </div>

        {/* Task Panel */}
        {selectedTask && (
          <TaskPanel
            task={selectedTask}
            allTasks={tasks}
            onClose={() => setSelectedTaskId(undefined)}
          />
        )}

        {/* Thread Panel */}
        {threadParentId && threadParent && (
          <ThreadPanel
            channelName={activeChannel.name}
            parentMessage={threadParent}
            replies={replies}
            members={activeChannel.members.filter((m) => m !== "user")}
            memberDisplayNames={Object.fromEntries(agents.map((a) => [a.dirName, a.displayName ?? a.name]))}
            onClose={handleCloseThread}
            onSendReply={sendReply}
          />
        )}
      </div>
      {showSettings && activeChannel && (
        <ChannelSettingsModal
          channel={activeChannel}
          agents={agents}
          onClose={() => setShowSettings(false)}
          onUpdated={() => refreshChannels()}
          onDeleted={() => {
            refreshChannels();
            navigate("/");
          }}
        />
      )}
      {showCreateThread && (
        <CreateThreadModal
          channelName={activeChannel.name}
          members={activeChannel.members.filter((m) => m !== "user")}
          memberDisplayNames={Object.fromEntries(agents.map((a) => [a.dirName, a.displayName ?? a.name]))}
          onClose={() => setShowCreateThread(false)}
          onSubmit={handleCreateThread}
        />
      )}
    </>
  );
}
