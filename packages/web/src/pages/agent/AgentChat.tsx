import { useChannelMessages } from "../../hooks/useChannelMessages";
import { MessageList } from "../../components/message/MessageList";
import { MessageInput } from "../../components/input/MessageInput";

interface AgentChatProps {
  agentName: string;
  dmChannelId: string | null;
}

export function AgentChat({ agentName, dmChannelId }: AgentChatProps) {
  const { messages, loading, sendMessage } = useChannelMessages(dmChannelId);

  if (!dmChannelId) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-400 text-sm">
        No DM channel found for {agentName}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-zinc-400 text-sm">
            Loading...
          </div>
        ) : (
          <MessageList messages={messages} />
        )}
      </div>
      <MessageInput
        onSend={async (content) => { await sendMessage(content); }}
        placeholder={`Message ${agentName}...`}
      />
    </div>
  );
}
