import { useState, useCallback, useEffect } from "react";

interface Conversation {
  id: string;
  title: string;
  channel: string;
  createdAt: string;
}

interface Message {
  role: string;
  content: string;
}

const API_BASE = "/api/chat";

export function useChat() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchConversations = useCallback(async () => {
    const res = await fetch(`${API_BASE}/conversations`);
    const data: Conversation[] = await res.json();
    setConversations(data);
  }, []);

  const createConversation = useCallback(
    async (title?: string) => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/conversations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: title || "New Conversation" }),
        });
        const conv: Conversation = await res.json();
        setConversations((prev) => [...prev, conv]);
        setCurrentId(conv.id);
        setMessages([]);
        return conv;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const selectConversation = useCallback(async (id: string) => {
    setCurrentId(id);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/conversations/${id}/messages`);
      const msgs: Message[] = await res.json();
      setMessages(msgs);
    } finally {
      setLoading(false);
    }
  }, []);

  const sendMessage = useCallback(
    async (content: string) => {
      if (!currentId) return;
      setMessages((prev) => [...prev, { role: "user", content }]);
      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/conversations/${currentId}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
          },
        );
        const reply: Message = await res.json();
        setMessages((prev) => [...prev, reply]);
      } finally {
        setLoading(false);
      }
    },
    [currentId],
  );

  // Load conversations on mount
  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  return {
    conversations,
    currentId,
    messages,
    loading,
    fetchConversations,
    createConversation,
    selectConversation,
    sendMessage,
  };
}
