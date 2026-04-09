import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

const components: Components = {
  // Code blocks & inline code
  pre({ children }) {
    return (
      <pre className="bg-code-bg text-white p-3 font-mono text-[11px] leading-relaxed thick-border overflow-x-auto my-3">
        {children}
      </pre>
    );
  },
  code({ className, children, ...props }) {
    const isBlock = className?.startsWith("language-") || className?.startsWith("hljs");
    if (isBlock) {
      return (
        <code className={`${className ?? ""} font-mono`} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-code-bg text-white px-1.5 py-0.5 font-mono text-[0.85em] font-medium border border-black"
        {...props}
      >
        {children}
      </code>
    );
  },

  // Tables
  table({ children }) {
    return (
      <div className="overflow-x-auto thick-border my-3">
        <table className="w-full text-xs font-bold">{children}</table>
      </div>
    );
  },
  thead({ children }) {
    return <thead className="bg-cyan-accent">{children}</thead>;
  },
  th({ children }) {
    return (
      <th className="p-2 text-left border-b-2 border-black thick-border-r last:border-r-0">
        {children}
      </th>
    );
  },
  tr({ children }) {
    return (
      <tr className="border-b-2 border-black last:border-b-0 bg-white hover:bg-highlight-yellow/50 transition-colors">
        {children}
      </tr>
    );
  },
  td({ children }) {
    return (
      <td className="p-2 thick-border-r last:border-r-0">{children}</td>
    );
  },

  // Headings
  h1({ children }) {
    return (
      <h1 className="font-headline font-black text-lg uppercase mt-4 mb-2 border-b-2 border-black pb-1">
        {children}
      </h1>
    );
  },
  h2({ children }) {
    return (
      <h2 className="font-headline font-black text-base uppercase mt-3 mb-1.5">
        {children}
      </h2>
    );
  },
  h3({ children }) {
    return (
      <h3 className="font-headline font-bold text-sm uppercase mt-2 mb-1">
        {children}
      </h3>
    );
  },

  // Lists
  ul({ children }) {
    return <ul className="list-disc list-inside space-y-1 my-2 pl-1">{children}</ul>;
  },
  ol({ children }) {
    return <ol className="list-decimal list-inside space-y-1 my-2 pl-1">{children}</ol>;
  },
  li({ children }) {
    return <li className="text-sm leading-relaxed">{children}</li>;
  },

  // Blockquote
  blockquote({ children }) {
    return (
      <blockquote className="border-l-[3px] border-black bg-highlight-yellow/40 pl-3 py-1 my-2 italic">
        {children}
      </blockquote>
    );
  },

  // Links
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-bold text-primary underline decoration-2 underline-offset-2 hover:text-secondary transition-colors"
      >
        {children}
      </a>
    );
  },

  // Paragraphs
  p({ children }) {
    return <p className="my-1.5 leading-relaxed">{children}</p>;
  },

  // Horizontal rule
  hr() {
    return <hr className="border-t-2 border-black my-3" />;
  },

  // Strong / Em
  strong({ children }) {
    return <strong className="font-black">{children}</strong>;
  },
};

interface MarkdownContentProps {
  content: string;
  compact?: boolean;
}

export function MarkdownContent({ content, compact }: MarkdownContentProps) {
  const sizeClass = compact ? "text-[11px]" : "text-sm";

  return (
    <div className={`markdown-content ${sizeClass} mt-1`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
