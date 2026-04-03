import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type KeyboardEvent,
} from "react";
import { useAgentChat } from "../../hooks/useAgentChat";

interface WorkflowInfo {
  id: string;
  name: string;
  project?: string;
  stepsCount: number;
  triggers: string[];
}

export function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchWorkflows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/workflows");
      if (res.ok) {
        setWorkflows(await res.json());
      } else {
        setError(`HTTP ${res.status}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkflows();
  }, [fetchWorkflows]);

  const {
    messages,
    loading: chatLoading,
    sendMessage,
    ready,
  } = useAgentChat("workflow-manager", fetchWorkflows);

  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const text = input.trim();
    if (!text || chatLoading || !ready) return;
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
    <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
      {/* Left: Workflow List */}
      <div
        style={{
          flex: 1,
          minWidth: 400,
          overflowY: "auto",
          padding: "32px 40px",
          borderRight: "1px solid #e0e0e0",
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>
          Workflows
        </h1>

        {loading ? (
          <div style={{ padding: 32, color: "#888", fontSize: 15 }}>
            Loading workflows...
          </div>
        ) : error ? (
          <div style={{ padding: 32, color: "#cc0000", fontSize: 15 }}>
            Failed to load workflows: {error}
          </div>
        ) : workflows.length === 0 ? (
          <div
            style={{
              padding: 40,
              textAlign: "center",
              color: "#888",
              fontSize: 15,
              backgroundColor: "#fff",
              borderRadius: 8,
              border: "1px solid #e0e0e0",
            }}
          >
            暂无工作流
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {workflows.map((wf) => (
              <div
                key={wf.id}
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 8,
                  border: "1px solid #e0e0e0",
                  padding: "18px 24px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 600 }}>
                      {wf.name}
                    </span>
                    <code
                      style={{
                        backgroundColor: "#f5f5f7",
                        padding: "2px 6px",
                        borderRadius: 4,
                        fontSize: 11,
                        color: "#666",
                        fontFamily: "monospace",
                      }}
                    >
                      {wf.id}
                    </code>
                  </div>
                  {wf.project && (
                    <span
                      style={{
                        fontSize: 12,
                        color: "#0066cc",
                        backgroundColor: "#e8f0fe",
                        padding: "2px 10px",
                        borderRadius: 4,
                        fontWeight: 500,
                      }}
                    >
                      {wf.project}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: 24,
                    fontSize: 13,
                    color: "#666",
                  }}
                >
                  <span>
                    <strong style={{ color: "#333" }}>{wf.stepsCount}</strong>{" "}
                    steps
                  </span>
                  <span>
                    Triggers:{" "}
                    {wf.triggers.length > 0 ? (
                      wf.triggers.map((t) => (
                        <span
                          key={t}
                          style={{
                            backgroundColor: "#f5f5f7",
                            padding: "1px 6px",
                            borderRadius: 3,
                            fontSize: 11,
                            marginLeft: 4,
                            fontFamily: "monospace",
                          }}
                        >
                          {t}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontStyle: "italic" }}>none</span>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Agent Chat Panel */}
      <div
        style={{
          width: 420,
          minWidth: 420,
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#f5f5f7",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid #e0e0e0",
            backgroundColor: "#fff",
            fontWeight: 600,
            fontSize: 15,
          }}
        >
          Workflow Assistant
        </div>

        {/* Messages */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 16px",
          }}
        >
          {!ready ? (
            <div
              style={{
                padding: 24,
                color: "#888",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              正在连接...
            </div>
          ) : messages.length === 0 ? (
            <div
              style={{
                padding: 24,
                color: "#888",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              试试输入"帮我创建一个每日备份工作流"
            </div>
          ) : (
            messages.map((msg, i) => (
              <div
                key={i}
                style={{
                  marginBottom: 12,
                  display: "flex",
                  justifyContent:
                    msg.role === "user" ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    maxWidth: "85%",
                    padding: "8px 14px",
                    borderRadius: 12,
                    backgroundColor:
                      msg.role === "user" ? "#0066cc" : "#ffffff",
                    color: msg.role === "user" ? "#fff" : "#1d1d1f",
                    boxShadow:
                      msg.role !== "user"
                        ? "0 1px 3px rgba(0,0,0,0.1)"
                        : "none",
                    fontSize: 13,
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {msg.content}
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div
          style={{
            padding: "12px 16px",
            borderTop: "1px solid #e0e0e0",
            backgroundColor: "#fff",
            display: "flex",
            gap: 8,
            alignItems: "flex-end",
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息..."
            rows={1}
            disabled={!ready}
            style={{
              flex: 1,
              padding: "8px 12px",
              border: "1px solid #d0d0d0",
              borderRadius: 8,
              fontSize: 13,
              lineHeight: 1.5,
              resize: "none",
              outline: "none",
              fontFamily: "inherit",
              maxHeight: 100,
            }}
          />
          <button
            onClick={handleSend}
            disabled={chatLoading || !input.trim() || !ready}
            style={{
              padding: "8px 16px",
              backgroundColor:
                chatLoading || !input.trim() || !ready ? "#ccc" : "#0066cc",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor:
                chatLoading || !input.trim() || !ready
                  ? "not-allowed"
                  : "pointer",
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: "nowrap",
            }}
          >
            {chatLoading ? "..." : "发送"}
          </button>
        </div>
      </div>
    </div>
  );
}
