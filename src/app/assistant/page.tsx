"use client";

import { useState } from "react";
import Link from "next/link";
import { ChatInterface, RecommendationsPanel, DocumentsPanel } from "@/app/components/chat";
import { useSession } from "@/lib/use-session";

export default function GrantAssistantPage() {
  const { user, loading, error, refresh } = useSession();
  const [currentConversation, setCurrentConversation] = useState<string>("");

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-900">
        <div className="text-gray-100">Loading...</div>
      </div>
    );
  }

  if (error) return <main className="p-8"><p role="alert">{error}</p><button onClick={() => void refresh()}>Retry</button></main>;

  if (!user || user.permissions.ai_assistant === false) {
    return <main className="p-8">Sign in with AI assistant access to continue. <Link className="underline" href="/login">Sign in</Link></main>;
  }

  return (
    <div className="bg-gray-900 text-gray-100 min-h-screen">
      {/* Main Layout */}
      <div className="flex gap-6 h-screen p-4">
        {/* Left Side: Chat Interface (60%) */}
        {user.id && (
          <div className="flex-[2] bg-gray-800 rounded-lg overflow-hidden shadow-lg">
            <ChatInterface 
              userId={user.id}
              organizationId={user.organizationId ?? undefined}
              onConversationChange={setCurrentConversation}
            />
          </div>
        )}

        {/* Right Side: Recommendations & Documents (40%) */}
        <div className="flex-1 space-y-4 overflow-hidden">
          {/* Recommendations */}
          <div className="h-1/2 overflow-y-auto bg-gray-800 rounded-lg shadow-lg p-4">
            <h2 className="font-bold text-lg mb-4 sticky top-0 bg-gray-800 py-2">
              Grant Recommendations
            </h2>
            {currentConversation && (
              <RecommendationsPanel
                conversationId={currentConversation}
                userId={user.id}
                organizationId={user.organizationId ?? undefined}
              />
            )}
            {!currentConversation && (
              <p className="text-gray-400">Start a conversation to see recommendations</p>
            )}
          </div>

          {/* Documents */}
          <div className="h-1/2 overflow-y-auto bg-gray-800 rounded-lg shadow-lg p-4">
            <h2 className="font-bold text-lg mb-4 sticky top-0 bg-gray-800 py-2">
              Documents
            </h2>
            {currentConversation && (
              <DocumentsPanel
                conversationId={currentConversation}
                userId={user.id}
                organizationId={user.organizationId ?? undefined}
              />
            )}
            {!currentConversation && (
              <p className="text-gray-400">Start a conversation to upload documents</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
