import { useState } from "react";

interface Props { language: string; code: string }

export function CodeBlock({ language, code }: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-2 border-2 border-black relative group">
      <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button onClick={handleCopy} className="bg-zinc-800 border border-zinc-700 px-2 py-1 text-[9px] uppercase font-bold text-white">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="bg-zinc-950 text-zinc-300 p-4 font-mono text-[11px] leading-relaxed overflow-x-auto">
        <div className="text-zinc-500 mb-2">// {language}</div>
        <pre className="m-0"><code>{code}</code></pre>
      </div>
    </div>
  );
}
