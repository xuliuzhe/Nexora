import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useApp } from "../App";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageInput } from "../components/chat/MessageInput";
import { MessageList } from "../components/chat/MessageList";
import { type MessageData } from "../components/chat/MessageItem";
import { ChannelSettingsModal } from "../components/modals/ChannelSettingsModal";
import { ThreadPanel } from "../components/thread/ThreadPanel";
import { ThreadMessage } from "../components/thread/ThreadMessage";
import { useMessages, type ChannelMessage } from "../hooks/useMessages";
import { useThread } from "../hooks/useThread";

/** Convert backend ChannelMessage to frontend MessageData */
function toMessageData(msg: ChannelMessage): MessageData {
  return {
    id: msg.id,
    author: msg.sender.name,
    authorRole: msg.sender.type === "agent" ? "AGENT" : undefined,
    time: new Date(msg.createdAt).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    content: msg.content,
    replyCount: msg.replyCount,
  };
}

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
    return () => { unsub1(); unsub2(); };
  }, [onWS, msgWS, threadWS]);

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
            onSend={handleSend}
          />
        </div>

        {/* Thread Panel */}
        {threadParentId && threadParent && (
          <ThreadPanel
            channelName={activeChannel.name}
            onClose={() => setThreadParentId(undefined)}
            onSendReply={sendReply}
          >
            {/* Thread Root */}
            <div className="p-3 bg-white thick-border space-y-2">
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 bg-black shrink-0 flex items-center justify-center">
                  <span className="text-white text-[8px] font-black">
                    {threadParent.sender.name.slice(0, 2)}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-[11px]">
                      {threadParent.sender.name}
                    </span>
                    <span className="text-[9px] opacity-40">
                      {new Date(threadParent.createdAt).toLocaleTimeString("zh-CN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-[11px] mt-1 whitespace-pre-wrap">
                    {threadParent.content}
                  </p>
                </div>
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
                author={r.sender.name}
                time={new Date(r.createdAt).toLocaleTimeString("zh-CN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                content={r.content}
                avatarBg={
                  r.sender.type === "user" ? "bg-avatar-purple" : "bg-black"
                }
                avatarIcon={r.sender.type === "user" ? "person" : undefined}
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
