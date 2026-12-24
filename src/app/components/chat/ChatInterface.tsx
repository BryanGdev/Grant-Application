"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { Send, Loader, Plus, MessageSquare, Sparkles } from "lucide-react";
import { PROFILE_UPDATE_EVENT, mergeProfileUpdate } from "@/lib/profile-merge";
import { OrganizationContextSchema } from "@/lib/ai-assist";
import { ASSISTANT_DRAFT_EVENT, ASSISTANT_DRAFT_KEY, ASSISTANT_WORKSPACE_REQUEST_EVENT, ASSISTANT_WORKSPACE_REVISION_EVENT, AssistantDraftSchema, WorkspaceRevisionSchema, type AssistantDraft, type DraftTransfer, type WorkspaceRequest, type WorkspaceRevision, type WorkspaceRevisionRequest } from "@/lib/assistant-draft";
import { useSession } from "@/lib/use-session";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  profileUpdate?: Record<string, unknown> | null;
  draft?: AssistantDraft;
  workspaceRevision?: WorkspaceRevision;
  applied?: boolean;
}

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  bedrockSessionId: string;
}

interface ChatProps {
  userId?: string;
  organizationId?: string;
  onConversationChange?: (conversationId: string) => void;
  className?: string;
  compact?: boolean;
}

// The profile lives on the signed-in organization in Aurora; fetch it so each message uses the current one.
async function readSavedProfile(): Promise<Record<string, unknown> | undefined> {
  const res = await fetch("/api/profile", { cache: "no-store" });
  if (!res.ok) throw new Error("The organization profile could not be loaded.");
  return (await res.json()).profile ?? undefined;
}

// API returns DB rows (snake_case); accept either shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalize<T>(row: any): T {
  return { ...row, ...row.metadata, createdAt: row.createdAt ?? row.created_at } as T;
}

export function ChatInterface({ userId, organizationId, onConversationChange, className = "h-screen", compact }: ChatProps) {
  const session = useSession();
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversation, setCurrentConversation] =
    useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(!compact);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const createNewConversation = useCallback(async (): Promise<Conversation | null> => {
    try {
      const res = await fetch("/api/ai/conversations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": userId || "anonymous",
          "x-org-id": organizationId || "default-org",
        },
        body: JSON.stringify({
          title: `Grant Discussion ${new Date().toLocaleDateString()}`,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const newConversation = normalize<Conversation>(data.conversation);
        setConversations((prev) => [newConversation, ...prev]);
        setCurrentConversation(newConversation);
        setMessages([]);
        setChatError(null);
        return newConversation;
      }
      setChatError("Chat history can't be saved right now, but the assistant still works.");
    } catch (error) {
      console.error("Failed to create conversation:", error);
      setChatError("Chat history can't be saved right now, but the assistant still works.");
    }
    const local: Conversation = { id: `local-${Date.now()}`, title: "Grant Discussion", createdAt: new Date().toISOString(), bedrockSessionId: "" };
    setCurrentConversation(local);
    setMessages([]);
    return local;
  }, [userId, organizationId]);

  useEffect(() => {
    let active = true;
    fetch("/api/ai/conversations", {
      headers: { "x-user-id": userId || "anonymous", "x-org-id": organizationId || "default-org" },
    }).then(async (res) => {
      if (!res.ok) throw new Error("Could not load chat history.");
      return res.json();
    }).then((data) => {
      if (!active) return;
      const list = (data.conversations || []).map((c: unknown) => normalize<Conversation>(c));
      setConversations(list);
      setChatError(null);
      if (list.length > 0) setCurrentConversation(list[0]);
      else void createNewConversation();
    }).catch((error) => {
      if (!active) return;
      console.error("Failed to load conversations:", error);
      void createNewConversation();
    });
    return () => { active = false; };
  }, [userId, organizationId, createNewConversation]);

  const conversationId = currentConversation?.id;
  useEffect(() => {
    if (conversationId && !conversationId.startsWith("local-")) {
      let active = true;
      fetch(`/api/ai/conversations/${conversationId}/messages`, {
        headers: { "x-user-id": userId || "anonymous", "x-org-id": organizationId || "default-org" },
      }).then(async (res) => {
        if (!res.ok) throw new Error("Could not load messages.");
        return res.json();
      }).then((data) => {
        if (!active) return;
        setMessages((data.messages || []).map((m: unknown) => normalize<Message>(m)));
        onConversationChange?.(conversationId);
      }).catch((error) => {
        if (!active) return;
        console.error("Failed to load messages:", error);
        setChatError("Could not load chat history. Please try again.");
      });
      return () => { active = false; };
    }
  }, [conversationId, userId, organizationId, onConversationChange]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function applyProfileUpdate(message: Message) {
    if (!message.profileUpdate) return;
    try {
      const current = await readSavedProfile();
      if (!current) throw new Error("No organization profile is available for this account.");
      const merged = mergeProfileUpdate(current, message.profileUpdate);
      const res = await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ profile: merged }) });
      if (!res.ok) throw new Error(res.status === 403 ? "Your administrator has not allowed you to edit the organization profile." : "The profile could not be saved. Please try again.");
      window.dispatchEvent(new CustomEvent(PROFILE_UPDATE_EVENT, { detail: merged }));
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, applied: true } : m)));
      setChatError(null);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "The profile could not be saved.");
    }
  }

  function transferDraft(draft: AssistantDraft, target: DraftTransfer["target"]) {
    if (!session.user || !session.user.permissions.grant_studio) {
      setChatError("Your administrator has not enabled Grant Studio for this account.");
      return;
    }
    const transfer: DraftTransfer = { ...draft, target, userId: session.user.id };
    if (window.location.pathname === "/") {
      window.dispatchEvent(new CustomEvent(ASSISTANT_DRAFT_EVENT, { detail: transfer }));
    } else {
      sessionStorage.setItem(ASSISTANT_DRAFT_KEY, JSON.stringify(transfer));
      router.push("/");
    }
  }

  function applyRevision(message: Message) {
    if (!session.user?.permissions.grant_studio) {
      setChatError("Your administrator has not enabled Grant Studio for this account.");
      return;
    }
    const revision = WorkspaceRevisionSchema.safeParse(message.workspaceRevision);
    if (!revision.success) {
      setChatError("This revision is invalid. Ask the assistant to prepare it again.");
      return;
    }
    const outcome: { result?: { ok: true } | { error: string } } = {};
    window.dispatchEvent(new CustomEvent<WorkspaceRevisionRequest>(ASSISTANT_WORKSPACE_REVISION_EVENT, {
      detail: { revision: revision.data, receive: (result) => { outcome.result = result; } },
    }));
    if (!outcome.result) {
      setChatError("Open the dashboard with your proposal loaded before applying this revision.");
    } else if ("error" in outcome.result) {
      setChatError(outcome.result.error);
    } else {
      setMessages((current) => current.map((item) => item.id === message.id ? { ...item, applied: true } : item));
      setChatError(null);
    }
  }

  async function sendMessage() {
    const text = inputValue;
    if (!text.trim() || isLoading) return;
    let workspaceDraft: AssistantDraft | undefined;
    window.dispatchEvent(new CustomEvent<WorkspaceRequest>(ASSISTANT_WORKSPACE_REQUEST_EVENT, {
      detail: { content: text, receive: (draft) => { workspaceDraft = draft; } },
    }));
    if (workspaceDraft && !AssistantDraftSchema.safeParse(workspaceDraft).success) {
      setChatError("The workspace draft is too large to share with the assistant. Shorten it to 30,000 characters or fewer.");
      return;
    }
    setIsLoading(true);
    const conversation = currentConversation ?? (await createNewConversation());
    if (!conversation) {
      setIsLoading(false);
      return;
    }

    const messageContent = text; // Save before clearing

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: messageContent,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
    setIsLoading(true);

    try {
      const res = await fetch(
        `/api/ai/conversations/${conversation.id}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": userId || "anonymous",
            "x-org-id": organizationId || "default-org",
          },
          body: JSON.stringify({
            content: messageContent, // Use saved content
            profile: OrganizationContextSchema.strip().parse((await readSavedProfile()) ?? {}),
            history: messages.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 30001), ...(m.draft ? { draft: m.draft } : {}), ...(m.workspaceRevision ? { workspaceRevision: m.workspaceRevision } : {}) })),
            workspaceDraft,
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const assistantMessage: Message = {
          id: data.message.id,
          role: "assistant",
          content: data.message.content,
          createdAt: data.message.created_at,
          profileUpdate: data.profileUpdate ?? null,
          draft: data.draft,
          workspaceRevision: data.workspaceRevision,
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setChatError(null);
        if (data.draft && (data.transferTarget === "proposal" || data.transferTarget === "studio")) {
          transferDraft(data.draft, data.transferTarget);
        }
      } else {
        const error = await res.json().catch(() => ({}));
        setChatError(error.message || error.error || "The assistant could not complete your request. Please try again.");
      }
    } catch (error) {
      console.error("Error sending message:", error);
      setChatError(error instanceof Error ? error.message : "The assistant could not complete your request.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className={`flex ${className} bg-gray-900 text-gray-100`}>
      {/* Sidebar */}
      <div
        className={`${
          isSidebarOpen ? "w-64" : "w-0"
        } transition-all duration-300 bg-gray-800 border-r border-gray-700 flex flex-col overflow-hidden`}
      >
        {isSidebarOpen && (
          <>
            <div className="p-4 border-b border-gray-700">
              <button
                onClick={createNewConversation}
                className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition"
              >
                <Plus size={20} />
                New Chat
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => setCurrentConversation(conv)}
                  className={`w-full text-left px-4 py-3 border-l-4 transition ${
                    currentConversation?.id === conv.id
                      ? "bg-gray-700 border-blue-500"
                      : "border-transparent hover:bg-gray-700"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <MessageSquare size={16} className="mt-1 flex-shrink-0" />
                    <div className="flex-1 overflow-hidden">
                      <p className="text-sm font-medium truncate">{conv.title}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(conv.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <div className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 hover:bg-gray-700 rounded"
            >
              ☰
            </button>
            <Sparkles size={24} className="text-blue-400" />
            <h1 className="text-xl font-bold">
              {currentConversation?.title || "Grant AI Assistant"}
            </h1>
          </div>
        </div>

        {/* Messages Container */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {messages.length > 0 && <p className="rounded bg-gray-800 px-3 py-2 text-xs text-gray-300">What is your organization&apos;s website URL? Share it and I can suggest profile information for you to review.</p>}
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-gray-400">
              <Sparkles size={48} className="mb-4 text-gray-600" />
              <p className="text-lg font-medium">Start a new conversation</p>
              <p className="text-sm text-center">What is your organization&apos;s website URL? I can use it to suggest information for your Organization Profile for you to review and apply.</p>
              <p className="mt-2 text-sm text-center">You can also ask me to search live funding sources or draft a proposal.</p>
            </div>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex ${
                message.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] px-4 py-3 rounded-lg ${
                  message.role === "user"
                    ? "bg-blue-600 text-white rounded-br-none"
                    : "bg-gray-700 text-gray-100 rounded-bl-none"
                }`}
              >
                {message.role === "assistant" ? (
                  <div className="text-sm space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-semibold [&_strong]:font-semibold [&_a]:underline">
                    <ReactMarkdown>{message.content}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                )}
                {message.profileUpdate && (
                  <div className="mt-3">
                  <p className="text-xs font-semibold">Proposed profile changes (review before applying)</p>
                  <dl className="mt-1 space-y-1 text-xs">
                    {Object.entries(message.profileUpdate).map(([key, value]) => <div key={key}><dt className="font-semibold">{key}</dt><dd className="whitespace-pre-wrap">{Array.isArray(value) ? value.join(", ") : String(value)}</dd></div>)}
                  </dl>
                  <button
                    onClick={() => applyProfileUpdate(message)}
                    disabled={message.applied}
                    className="mt-3 w-full rounded bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:bg-gray-600"
                  >
                    {message.applied ? "Applied to Organization Profile" : "Apply to Organization Profile"}
                  </button>
                  </div>
                )}
                {message.draft && <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => transferDraft(message.draft!, "studio")} className="rounded bg-blue-600 px-3 py-2 text-xs hover:bg-blue-500">Open draft in Grant Studio</button>
                  <button onClick={() => transferDraft(message.draft!, "proposal")} className="rounded bg-blue-600 px-3 py-2 text-xs hover:bg-blue-500">Open draft in Proposal workspace</button>
                </div>}
                {message.workspaceRevision && <div className="mt-3">
                  <button onClick={() => applyRevision(message)} disabled={message.applied} className="rounded bg-emerald-600 px-3 py-2 text-xs hover:bg-emerald-500 disabled:bg-gray-600">
                    {message.applied ? "Applied to current proposal" : `Apply ${message.workspaceRevision.heading} to current proposal`}
                  </button>
                  {message.applied && <p className="mt-1 text-xs">Changes are being saved in the Proposal workspace. Check its save status.</p>}
                </div>}
                <p
                  className={`text-xs mt-1 ${
                    message.role === "user"
                      ? "text-blue-200"
                      : "text-gray-400"
                  }`}
                >
                  {new Date(message.createdAt).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-gray-700 text-gray-100 px-4 py-3 rounded-lg rounded-bl-none">
                <Loader size={20} className="animate-spin" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="bg-gray-800 border-t border-gray-700 px-6 py-4">
          {chatError && <p className="mb-2 rounded bg-red-900/60 px-3 py-2 text-xs text-red-100">{chatError}</p>}
          <div className="flex gap-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              placeholder="Ask about grants..."
              className="flex-1 bg-gray-700 text-white px-4 py-2 rounded border border-gray-600 focus:outline-none focus:border-blue-500"
              disabled={isLoading}
            />
            <button
              onClick={() => sendMessage()}
              disabled={isLoading || !inputValue.trim()}
              className="p-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 rounded transition"
            >
              {isLoading ? (
                <Loader size={20} className="animate-spin" />
              ) : (
                <Send size={20} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
