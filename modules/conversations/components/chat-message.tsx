import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ChatMessageProps {
  role: "user" | "assistant";
  content: string;
}

function normalizeMarkdown(content: string) {
  return content
    .replace(/\\([*#_~`-])/g, "$1")
    .replace(/\\\./g, ".");
}

export function ChatMessage({ role, content }: ChatMessageProps) {
  const isUser = role === "user";

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
          isUser
            ? "bg-blue-600 text-white"
            : "border border-gray-200 bg-white text-gray-800"
        }`}
      >
        <div className="mb-1 text-xs font-semibold opacity-70">
          {isUser ? "You" : "AgentFlow AI"}
        </div>

        <div className="prose prose-sm max-w-none break-words prose-headings:font-semibold prose-headings:text-gray-900 prose-p:my-2 prose-p:leading-6 prose-strong:font-semibold prose-ul:my-2 prose-ol:my-2 prose-li:my-1 prose-a:text-blue-600 prose-a:underline prose-pre:overflow-x-auto">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {normalizeMarkdown(content)}
            </ReactMarkdown>
        </div>
      </div>
    </div>
  );
}