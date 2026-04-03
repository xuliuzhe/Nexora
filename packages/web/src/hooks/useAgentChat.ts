import { useState, useCallback, useEffect, useRef } from "react";

interface Message {
  role: string;
  content: string;
}

const API_BASE = "/api/chat";

/**
 * Simplified chat hook for a single conversation targeting a specific Agent.
 * Auto-creates a conversation on mount; sendMessage always includes { agent }.
 */
export function useAgentChat(agentName: string, onAssistantReply?: () => void) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const initRef = useRef(false);

  // Auto-create a conversation on mount
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/conversations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: `${agentName} session` }),
        });
        const conv = await res.json();
        setConversationId(conv.id);
        setReady(true);
      } catch {
        // Conversation creation failed — stay not-ready
      }
    })();
  }, [agentName]);

  const sendMessage = useCallback(
    async (content: string) => {
      if (!conversationId) return;
      setMessages((prev) => [...prev, { role: "user", content }]);
      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/conversations/${conversationId}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content, agent: agentName }),
          },
        );
        const reply: Message = await res.json();
        setMessages((prev) => [...prev, reply]);
        onAssistantReply?.();
      } finally {
        setLoading(false);
      }
    },
    [conversationId, agentName, onAssistantReply],
  );

  return { messages, loading, sendMessage, ready };
}
