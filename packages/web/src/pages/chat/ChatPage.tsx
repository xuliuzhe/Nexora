import { useRef, useEffect, useState, type KeyboardEvent } from "react";
import { useChat } from "../../hooks/useChat";

export function ChatPage() {
  const {
    conversations,
    currentId,
    messages,
    loading,
    createConversation,
    selectConversation,
    sendMessage,
  } = useChat();

  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    sendMessage(text);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* Sidebar */}
      <div
        style={{
          width: 260,
          minWidth: 260,
          borderRight: "1px solid #e0e0e0",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#ffffff",
        }}
      >
        <div
          style={{
            padding: "16px",
            borderBottom: "1px solid #e0e0e0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 16 }}>Nexora Chat</span>
          <button
            onClick={() => createConversation()}
            style={{
              padding: "6px 14px",
              backgroundColor: "#0066cc",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            + New
          </button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
          {conversations.length === 0 && (
            <div
              style={{
                padding: 16,
                color: "#888",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              No conversations yet
            </div>
          )}
          {conversations.map((conv) => (
            <div
              key={conv.id}
              onClick={() => selectConversation(conv.id)}
              style={{
                padding: "10px 12px",
                marginBottom: 4,
                borderRadius: 6,
                cursor: "pointer",
                backgroundColor:
                  conv.id === currentId ? "#e8f0fe" : "transparent",
                fontWeight: conv.id === currentId ? 600 : 400,
                fontSize: 14,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {conv.title}
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
        }}
      >
        {!currentId ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#888",
              fontSize: 15,
            }}
          >
            Select or create a conversation to start chatting
          </div>
        ) : (
          <>
            {/* Messages */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "24px 32px",
              }}
            >
              {messages.map((msg, i) => (
                <div
                  key={i}
                  style={{
                    marginBottom: 16,
                    display: "flex",
                    justifyContent:
                      msg.role === "user" ? "flex-end" : "flex-start",
                  }}
                >
                  <div
                    style={{
                      maxWidth: "70%",
                      padding: "10px 16px",
                      borderRadius: 12,
                      backgroundColor:
                        msg.role === "user" ? "#0066cc" : "#ffffff",
                      color: msg.role === "user" ? "#fff" : "#1d1d1f",
                      boxShadow:
                        msg.role === "assistant"
                          ? "0 1px 3px rgba(0,0,0,0.1)"
                          : "none",
                      fontSize: 14,
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <div
              style={{
                padding: "16px 32px",
                borderTop: "1px solid #e0e0e0",
                backgroundColor: "#ffffff",
                display: "flex",
                gap: 12,
                alignItems: "flex-end",
              }}
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type a message... (Enter to send, Shift+Enter for newline)"
                rows={1}
                style={{
                  flex: 1,
                  padding: "10px 14px",
                  border: "1px solid #d0d0d0",
                  borderRadius: 8,
                  fontSize: 14,
                  lineHeight: 1.5,
                  resize: "none",
                  outline: "none",
                  fontFamily: "inherit",
                  maxHeight: 120,
                }}
              />
              <button
                onClick={handleSend}
                disabled={loading || !input.trim()}
                style={{
                  padding: "10px 20px",
                  backgroundColor:
                    loading || !input.trim() ? "#ccc" : "#0066cc",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor:
                    loading || !input.trim() ? "not-allowed" : "pointer",
                  fontSize: 14,
                  fontWeight: 500,
                  whiteSpace: "nowrap",
                }}
              >
                {loading ? "Sending..." : "Send"}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
