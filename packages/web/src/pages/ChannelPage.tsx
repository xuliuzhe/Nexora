import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useApp } from "../App";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageInput } from "../components/chat/MessageInput";
import { MessageList } from "../components/chat/MessageList";
import { type MessageData } from "../components/chat/MessageItem";
import { ChannelSettingsModal } from "../components/modals/ChannelSettingsModal";
import { TaskBar } from "../components/task/TaskBar";
import { TaskPanel } from "../components/task/TaskPanel";
import { ThreadPanel } from "../components/thread/ThreadPanel";
import { ThreadMessage } from "../components/thread/ThreadMessage";
import { useMessages } from "../hooks/useMessages";
import { useThread } from "../hooks/useThread";
import { useTasks } from "../hooks/useTasks";
import { toMessageData } from "../utils/toMessageData";

export function ChannelPage() {
  const { channelId } = useParams();
  const navigate = useNavigate();
  const { channels, agents, onWS, refreshChannels } = useApp();

  // Resolve the active channel
  const activeChannel =
    channels.find((c) => c.id === channelId) ?? channels[0];
  const activeId = activeChannel?.id;

  const [showSettings, setShowSettings] = useState(false);

  // Redirect to first channel if no channelId param
  useEffect(() => {
    if (!channelId && activeChannel) {
      navigate(`/channel/${activeChannel.id}`, { replace: true });
    }
  }, [channelId, activeChannel, navigate]);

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
  }, []);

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
            memberDisplayNames={Object.fromEntries(agents.map((a) => [a.dirName, a.name]))}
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
            onClose={() => setThreadParentId(undefined)}
            onSendReply={sendReply}
          >
            {/* Thread Root */}
            <div
              className={`p-3 space-y-2 ${
                threadParent.author.type === "agent"
                  ? "bg-msg-bg thick-border comic-shadow border-l-[4px] border-l-sidebar-bg"
                  : threadParent.author.type === "user"
                    ? "bg-msg-user-bg thick-border"
                    : "bg-msg-bg thick-border"
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`w-6 h-6 shrink-0 thick-border flex items-center justify-center ${
                    threadParent.author.type === "agent"
                      ? "bg-sidebar-bg"
                      : threadParent.author.type === "user"
                        ? "bg-active-pink"
                        : "bg-black"
                  }`}
                >
                  <span
                    className={`text-[8px] font-black ${
                      threadParent.author.type === "user" ? "text-white" : "text-black"
                    }`}
                  >
                    {(threadParent.author.displayName ?? threadParent.author.name).slice(0, 2)}
                  </span>
                </div>
                <span className="font-headline font-black text-[11px] uppercase tracking-tight">
                  {threadParent.author.displayName ?? threadParent.author.name}
                </span>
                <span className="text-[9px] opacity-40 ml-auto shrink-0">
                  {new Date(threadParent.createdAt).toLocaleTimeString("zh-CN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="pl-8">
                <p className="text-[11px] whitespace-pre-wrap">
                  {threadParent.content}
                </p>
              </div>
            </div>

            {/* Reply Separator */}
            {replies.length > 0 && (
              <div className="flex items-center gap-4 py-2">
                <div className="flex-1 h-[1px] bg-black/10" />
                <span className="text-[10px] text-gray-400 font-bold uppercase">
                  {replies.length} {replies.length === 1 ? "reply" : "replies"}
                </span>
                <div className="flex-1 h-[1px] bg-black/10" />
              </div>
            )}

            {/* Thread Replies */}
            {replies.map((r) => (
              <ThreadMessage
                key={r.id}
                author={r.author.displayName ?? r.author.name}
                authorType={r.author.type}
                time={new Date(r.createdAt).toLocaleTimeString("zh-CN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                content={r.content}
              />
            ))}
          </ThreadPanel>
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
    </>
  );
}
