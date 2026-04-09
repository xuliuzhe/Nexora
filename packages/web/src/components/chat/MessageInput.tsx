import { useRef, useState } from "react";

interface MessageInputProps {
  channelName: string;
  members?: string[];
  memberDisplayNames?: Record<string, string>;
  onSend: (content: string, asTask: boolean) => void;
  placeholder?: string;
  compact?: boolean;
  hideTaskToggle?: boolean;
}

export function MessageInput({
  channelName,
  members = [],
  memberDisplayNames = {},
  onSend,
  placeholder,
  compact,
  hideTaskToggle,
}: MessageInputProps) {
  const [content, setContent] = useState("");
  const [asTask, setAsTask] = useState(false);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionFilter, setMentionFilter] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredMembers = members.filter((m) => {
    const q = mentionFilter.toLowerCase();
    const display = (memberDisplayNames[m] ?? m).toLowerCase();
    return m.toLowerCase().includes(q) || display.includes(q);
  });

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setContent(val);

    // Detect @ mentions (supports CJK characters)
    const cursorPos = e.target.selectionStart ?? val.length;
    const textBeforeCursor = val.slice(0, cursorPos);
    const atMatch = textBeforeCursor.match(/@([^\s]*)$/);
    if (atMatch) {
      setMentionFilter(atMatch[1]);
      setShowMentions(true);
    } else {
      setShowMentions(false);
      setMentionFilter("");
    }
  }

  function insertMention(memberName: string) {
    const displayName = memberDisplayNames[memberName] ?? memberName;
    const cursorPos = inputRef.current?.selectionStart ?? content.length;
    const textBeforeCursor = content.slice(0, cursorPos);
    const atIdx = textBeforeCursor.lastIndexOf("@");
    const newContent = `${content.slice(0, atIdx)}@${displayName} ${content.slice(cursorPos)}`;
    setContent(newContent);
    setShowMentions(false);
    setMentionFilter("");
    // Restore focus
    setTimeout(() => {
      inputRef.current?.focus();
      const newPos = atIdx + displayName.length + 2;
      inputRef.current?.setSelectionRange(newPos, newPos);
    }, 0);
  }

  function handleSend() {
    if (!content.trim()) return;
    onSend(content.trim(), asTask);
    setContent("");
    setShowMentions(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape" && showMentions) {
      setShowMentions(false);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !showMentions) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="p-4 thick-border-t bg-white shrink-0 relative">
      {/* @mention dropdown */}
      {showMentions && filteredMembers.length > 0 && (
        <div className="absolute bottom-full left-4 right-4 mb-1 bg-white thick-border comic-shadow max-h-40 overflow-y-auto z-20">
          <div className="px-3 py-1.5 thick-border-b">
            <span className="text-[10px] font-bold uppercase opacity-50">MENTION AGENT</span>
          </div>
          {filteredMembers.map((member) => (
            <button
              key={member}
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(member);
              }}
              className="w-full text-left px-3 py-1.5 text-sm font-medium hover:bg-black/5 flex items-center gap-2"
            >
              <span className="text-xs opacity-50">@</span>
              {memberDisplayNames[member] ?? member}
            </button>
          ))}
        </div>
      )}

      <div className={`thick-border p-0 flex flex-col ${compact ? "h-20" : "h-28"}`}>
        <input
          ref={inputRef}
          type="text"
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          className={`flex-1 px-4 ${compact ? "py-1 text-xs" : "py-2 text-sm"} focus:outline-none border-none placeholder:text-stone-400`}
          placeholder={placeholder ?? `Message #${channelName}`}
        />
        <div className="flex items-center justify-between p-2 thick-border-t bg-gray-50">
          <div className="flex gap-2">
            <button className="p-1 thick-border bg-white hover:bg-surface-container-high">
              <span className="material-symbols-outlined text-lg">image</span>
            </button>
          </div>
          <div className="flex items-center gap-3">
            {!hideTaskToggle && (
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={asTask}
                  onChange={(e) => setAsTask(e.target.checked)}
                  className="border-2 border-black rounded-none w-4 h-4"
                />
                As Task
              </label>
            )}
            <button
              onClick={handleSend}
              disabled={!content.trim()}
              className={`thick-border px-6 py-1 font-black text-xs flex items-center gap-2 transition-colors ${
                content.trim()
                  ? "bg-send-bg hover:bg-active-pink hover:text-white comic-shadow active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
                  : "bg-send-bg opacity-50 cursor-not-allowed"
              }`}
            >
              Send
              <span className="material-symbols-outlined text-sm">send</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
