"use client";

import { useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import { Loader, Send } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string };

export function HelpCenterChat({ allowed }: { allowed: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || loading || !allowed) return;
    setLoading(true);
    setError("");
    setMessages((current) => [...current, { role: "user", content }]);
    try {
      const response = await fetch("/api/ai/help", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content, history: messages.slice(-20).map((message) => ({ ...message, content: message.content.slice(0, 8000) })) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "The Help Center could not answer. Please try again.");
      if (typeof body.answer !== "string" || !body.answer.trim()) throw new Error("The Help Center returned an empty answer. Please try again.");
      setMessages((current) => [...current, { role: "assistant", content: body.answer }]);
      setInput("");
    } catch (problem) {
      setMessages((current) => current.slice(0, -1));
      setError(problem instanceof Error ? problem.message : "The Help Center could not answer. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return <section aria-label="AI Help Center" className="flex h-full flex-col bg-gray-900 text-gray-100">
    <header className="border-b border-gray-700 bg-gray-800 px-5 py-4">
      <h2 className="text-lg font-bold">AI Help Center</h2>
      <p className="text-xs text-gray-300">Ask how to use KonnectGrant. This is an AI assistant, not a human agent.</p>
    </header>
    <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
      <p className="rounded bg-gray-800 px-3 py-2 text-sm text-gray-200">Ask about searching for grants, Grant Studio, proposals, or tracking submissions. Avoid sharing passwords or other sensitive information.</p>
      <p className="text-xs text-gray-300">Questions are sent to the configured AI provider. This conversation is not saved and is lost when you close this panel.</p>
      {!allowed && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">AI access is turned off for your account. Ask your organization administrator to enable it.</p>}
      {messages.map((message, index) => <div key={index} className={`rounded-lg px-4 py-3 text-sm ${message.role === "user" ? "ml-8 bg-blue-600 text-white" : "mr-8 bg-gray-700 text-gray-100"}`}>
        <span className="sr-only">{message.role === "user" ? "You: " : "AI Help Center: "}</span>
        {message.role === "assistant" ? <div className="space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:underline"><ReactMarkdown>{message.content}</ReactMarkdown></div> : <p className="whitespace-pre-wrap">{message.content}</p>}
      </div>)}
      {loading && <p role="status" className="text-sm text-gray-300">Thinking...</p>}
    </div>
    <form onSubmit={send} className="border-t border-gray-700 bg-gray-800 px-5 py-4">
      {error && <p role="alert" className="mb-2 rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</p>}
      <div className="flex gap-2">
        <input aria-label="Ask the Help Center" value={input} onChange={(event) => setInput(event.target.value)} maxLength={2000} placeholder="Ask a platform question..." disabled={!allowed || loading} className="min-w-0 flex-1 rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white" />
        <button type="submit" aria-label="Send question" disabled={!allowed || loading || !input.trim()} className="rounded bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:bg-gray-600">{loading ? <Loader size={20} className="animate-spin" /> : <Send size={20} />}</button>
      </div>
    </form>
  </section>;
}
