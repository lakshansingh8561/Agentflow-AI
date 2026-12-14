
"use client";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { ChatInput } from "./chat-input";
import { ChatMessage } from "./chat-message";
import { Menu, X, MoreVertical } from "lucide-react";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface Conversation {
  id: string;
  title: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

export function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isWaitingForFirstChunk, setIsWaitingForFirstChunk] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failedMessage, setFailedMessage] = useState<Message | null>(null);
  const [failedConversationId, setFailedConversationId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
  }, [messages, isLoading]);
  
  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target;

      if (
        target instanceof Element &&
        !target.closest("[data-conversation-menu]")
      ) {
        setOpenMenuId(null);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []); 

  async function loadConversations() {
    setIsHistoryLoading(true);
    setHistoryError(null);

    try {
      const response = await axios.get("/api/conversations");

      if (response.data.success) {
        setConversations(response.data.data);
      }
    } catch (err) {
      setHistoryError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to load conversation history."
          : "Something went wrong while loading history."
      );
    } finally {
      setIsHistoryLoading(false);
    }
  }// Select conversation
  async function loadConversation(conversationId: string) {
    setIsLoading(true);
    setError(null);

    try {
      const response = await axios.get(`/api/conversations/${conversationId}`);

      if (response.data.success) {
        setConversationId(conversationId);
        setMessages(response.data.data.messages);
        setFailedMessage(null);
        setFailedConversationId(null);
        setIsHistoryOpen(false); // close sidebar when conversation is selected
      }
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to load conversation."
          : "Something went wrong while loading conversation."
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function openConversation(id: string) {
    try {
      setHistoryError(null);

      const response = await axios.get(`/api/conversations/${id}`);

      if (!response.data.success) {
        throw new Error("Unable to open conversation.");
      }

      const conversation = response.data.data;

      setMessages(
        conversation.messages
          .filter(
            (message: { role: string }) =>
              message.role === "user" || message.role === "assistant"
          )
          .map(
            (message: {
              id: string;
              role: "user" | "assistant";
              content: string;
            }) => ({
              id: message.id,
              role: message.role,
              content: message.content,
            })
          )
      );

      setConversationId(id);
      setFailedMessage(null);
      setFailedConversationId(null);
      setError(null);
      setIsHistoryOpen(false);
    } catch (err) {
      setHistoryError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to open conversation."
          : err instanceof Error
            ? err.message
            : "Something went wrong."
      );
    }
  }
  

  async function handleRenameConversation(id: string) {
    const trimmedTitle = newTitle.trim();

    if (!trimmedTitle || isRenaming) return;

    setIsRenaming(true);
    setHistoryError(null);

    try {
      await axios.patch(`/api/conversations/${id}`, {
        title: trimmedTitle,
      });

      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === id
            ? { ...conversation, title: trimmedTitle }
            : conversation
        )
      );

      setRenamingId(null);
      setNewTitle("");
    } catch (err) {
      setHistoryError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to rename conversation."
          : "Something went wrong while renaming."
      );
    } finally {
      setIsRenaming(false);
    }
  }


  async function handleDeleteConversation(id: string) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this conversation?"
    );

    if (!confirmed) return;

    setHistoryError(null);

    try {
      await axios.delete(`/api/conversations/${id}`);

      setConversations((current) =>
        current.filter((conversation) => conversation.id !== id)
      );

      if (conversationId === id) {
        setConversationId(null);
        setMessages([]);
        setError(null);
        setFailedMessage(null);
        setFailedConversationId(null);
      }

      setOpenMenuId(null);
    } catch (err) {
      setHistoryError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to delete conversation."
          : "Something went wrong while deleting."
      );
    }
  }

  
  async function handleSend(content: string, isRetry = false) {
    if (isLoading || (isRetry && !failedMessage)) return;

    setError(null);
    setIsLoading(true);
    setIsWaitingForFirstChunk(true);

    // Preserve failure details until a retry succeeds.
    if (!isRetry) {
      setFailedMessage(null);
      setFailedConversationId(null);
    }

    const userMessage: Message = isRetry
      ? failedMessage!
      : {
          id: crypto.randomUUID(),
          role: "user",
          content,
        };

    if (!isRetry) {
      setMessages((current) => [...current, userMessage]);
    }

    const targetConversationId = isRetry
      ? failedConversationId || conversationId
      : conversationId;

    let assistantContent = "";
    const assistantMessageId = crypto.randomUUID();
    let assistantMessageAdded = false;
    
    let renderTimeout: ReturnType<typeof setTimeout> | null = null;

    // Update the displayed assistant message using the accumulated content.
    function flushAssistantMessage() {
      if (!assistantMessageAdded) return;

      setMessages((current) =>
        current.map((message) =>
          message.id === assistantMessageId
            ? { ...message, content: assistantContent }
            : message,
        ),
      );
    }

    // Batch frequent Gemini chunks into fewer UI updates.
    function scheduleAssistantUpdate() {
      if (renderTimeout !== null) return;

      renderTimeout = setTimeout(() => {
        renderTimeout = null;
        flushAssistantMessage();
      }, 60);
    }

    let receivedDoneEvent = false;
    let streamErrorMessage: string | null = null;
    let returnedConversationId: string | null = targetConversationId;

    try {
      const response = await fetch("/api/ai/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: content,
          stream: true,
          ...(targetConversationId && {
            conversationId: targetConversationId,
          }),
          ...(isRetry && { retry: true }),
        }),
      });

      if (!response.ok) {
        const result = await response.json();

        returnedConversationId =
          result.data?.conversationId ?? returnedConversationId;

        throw new Error(
          result.error || "Unable to generate an AI response.",
        );
      }

      if (!response.body) {
        throw new Error("The server did not return a response stream.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      function processEvent(rawEvent: string) {
        const data = rawEvent
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");

        if (!data) return;

        const event = JSON.parse(data) as {
          type?: string;
          text?: string;
          error?: string;
          code?: string;
          conversationId?: string | null;
        };

        if (typeof event.conversationId === "string") {
          returnedConversationId = event.conversationId;
          setConversationId(event.conversationId);
        }

        if (event.type === "chunk" && typeof event.text === "string") {
          assistantContent += event.text;

          setIsWaitingForFirstChunk(false);

          if (!assistantMessageAdded) {
            assistantMessageAdded = true;

            // Display the first chunk immediately.
            setMessages((current) => [
              ...current,
              {
                id: assistantMessageId,
                role: "assistant",
                content: assistantContent,
              },
            ]);
          } else {
            // Batch subsequent chunks to reduce Markdown re-rendering.
            scheduleAssistantUpdate();
          }
        }

        if (event.type === "error") {
          streamErrorMessage =
            event.error || "Unable to complete the AI response.";

          throw new Error(streamErrorMessage);
        }

        if (event.type === "done") {
          receivedDoneEvent = true;
          setIsWaitingForFirstChunk(false);

          if (renderTimeout !== null) {
            clearTimeout(renderTimeout);
            renderTimeout = null;
          }

          flushAssistantMessage();
        }
      }

      while (true) {
        const { value, done } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n\n");

        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          processEvent(rawEvent);

          if (receivedDoneEvent) break;

          boundary = buffer.indexOf("\n\n");
        }

        if (receivedDoneEvent) break;
      }

      // Process a final event if the stream ended without a trailing delimiter.
      buffer += decoder.decode();

      if (!receivedDoneEvent && buffer.trim()) {
        processEvent(buffer);
      }

      if (!receivedDoneEvent) {
        throw new Error(
          "The AI response ended unexpectedly. Please try again.",
        );
      }

      // Clear retry state only after successful completion.
      setFailedMessage(null);
      setFailedConversationId(null);
      setError(null);
    } catch (err) {
      if (assistantMessageAdded) {
        setMessages((current) =>
          current.filter(
            (message) => message.id !== assistantMessageId,
          ),
        );
      }

      const retryConversationId =
        returnedConversationId || targetConversationId;

      if (retryConversationId) {
        setConversationId(retryConversationId);
        setFailedConversationId(retryConversationId);
      }

      // Keep the failed message available for another retry.
      setFailedMessage(userMessage);

      setError(
        streamErrorMessage ||
          (err instanceof Error
            ? err.message
            : "Unable to connect to the server. Please try again."),
      );
    } finally {
      if (renderTimeout !== null) {
        clearTimeout(renderTimeout);
      }

      setIsWaitingForFirstChunk(false);
      setIsLoading(false);
    }
  }


  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">
            {isHistoryOpen ? "Conversation History" : "AI Chat"}
          </h1>

          {!isHistoryOpen && (
            <p className="mt-1 text-sm text-gray-500">
              Chat with AgentFlow AI to manage your business workflows.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsHistoryOpen((current) => !current)}
          aria-label={isHistoryOpen ? "Close conversation history" : "Open conversation history"}
          title={isHistoryOpen ? "Close history" : "Conversation history"}
          className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 md:hidden"
        >
          {isHistoryOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>
      
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Conversation History Sidebar */}
        <aside
            className={`${isHistoryOpen ? "flex flex-1 min-h-0" : "hidden"} flex-col border-b border-gray-200 bg-white md:flex md:w-64 md:flex-none md:border-b-0 md:border-r`}
          >

          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
            {isHistoryLoading && (
              <p className="px-2 py-3 text-sm text-gray-500">
                Loading conversations...
              </p>
            )}

            {historyError && (
              <p role="alert" className="px-2 py-3 text-sm text-red-600">
                {historyError}
              </p>
            )}

            {!isHistoryLoading &&
              !historyError &&
              conversations.length === 0 && (
                <p className="px-2 py-3 text-sm text-gray-500">
                  No previous conversations.
                </p>
              )}
            
              {conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className="flex items-center gap-1 rounded-lg hover:bg-gray-100"
                >
                  {renamingId === conversation.id ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-1 p-1"
                      onSubmit={(event) => {
                        event.preventDefault();
                        handleRenameConversation(conversation.id);
                      }}
                    >
                      <input
                        autoFocus
                        value={newTitle}
                        onChange={(event) => setNewTitle(event.target.value)}
                        maxLength={255}
                        disabled={isRenaming}
                        className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-2 text-sm outline-none focus:border-blue-500"
                      />

                      <button
                        type="submit"
                        disabled={isRenaming || !newTitle.trim()}
                        className="rounded px-2 py-2 text-sm text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                        aria-label="Save conversation title"
                      >
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openConversation(conversation.id)}
                        className="min-w-0 flex-1 truncate rounded-lg px-3 py-3 text-left text-sm text-gray-700"
                        title={conversation.title}
                      >
                        {conversation.title}
                      </button>              
                       <div
                          data-conversation-menu
                          className="relative shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuId((current) =>
                                current === conversation.id ? null : conversation.id
                              )
                            }
                            className="rounded-md p-2 text-gray-500 hover:bg-gray-200 hover:text-gray-900"
                            aria-label={`Options for ${conversation.title}`}
                            title="More options"
                          >
                            <MoreVertical size={18} />
                          </button>

                          {openMenuId === conversation.id && (
                            <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(conversation.id);
                                  setNewTitle(conversation.title);
                                  setHistoryError(null);
                                  setOpenMenuId(null);
                                }}
                                className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                              >
                                Rename
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteConversation(conversation.id)}
                                className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                    </>
                  )}
                </div>
              ))}

          </div>
        </aside>

       {/* Chat Content */}
       <section
          className={`${isHistoryOpen ? "hidden" : "flex"} min-h-0 min-w-0 flex-1 flex-col md:flex`}
        >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-gray-50/70 p-3 sm:p-4 md:p-6">
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <h2 className="text-xl font-semibold text-gray-900">
                  How can I help you today?
                </h2>
                <p className="mt-2 max-w-md text-sm text-gray-500">
                  Ask questions, explore ideas, or get help with your business
                  workflows.
                </p>
              </div>
            )}

            {messages.map((message) => (
              <ChatMessage
                key={message.id}
                role={message.role}
                content={message.content}
              />
            ))}

           {isWaitingForFirstChunk && (
              <div className="flex items-center gap-3 text-sm text-gray-500">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                <span>AgentFlow AI is thinking...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
            
          </div>

          <div className="border-t border-gray-200 bg-white p-4">
          {error && (
                <div className="mb-3 flex items-center justify-between gap-3">
                    <p role="alert" className="text-sm text-red-600">
                    {error}
                    </p>

                    {failedMessage && (
                    <button
                        type="button"
                        onClick={() => handleSend(failedMessage.content, true)}
                        disabled={isLoading}
                        className="rounded-lg border border-blue-200 px-3 py-1.5 text-sm font-medium text-blue-600 transition hover:bg-blue-50 disabled:opacity-50"
                    >
                        Retry
                    </button>
                    )}
                </div>
            )}

            <ChatInput onSend={handleSend} disabled={isLoading} />
            <p className="mt-2 text-center text-xs text-gray-400">
              AI responses may contain inaccuracies.
            </p>
          </div>
        </section>
       </div>
     </div>  
  );
}
