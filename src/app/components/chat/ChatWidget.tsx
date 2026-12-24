"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle, X } from "lucide-react";
import { ChatInterface } from "./ChatInterface";
import { HelpCenterChat } from "./HelpCenterChat";
import { useSession } from "@/lib/use-session";

export const OPEN_ASSISTANT_EVENT = "open-ai-assistant";
export const OPEN_HELP_CENTER_EVENT = "open-help-center";
export const PROFILE_STORAGE_KEY = "goodgrant.organizationProfile";

// Any component can open the assistant; the user always writes the first message.
export function openAssistant() {
  window.dispatchEvent(new CustomEvent(OPEN_ASSISTANT_EVENT));
}

export function openHelpCenter() {
  window.dispatchEvent(new CustomEvent(OPEN_HELP_CENTER_EVENT));
}

export function ChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"assistant" | "help">("assistant");
  const [started, setStarted] = useState({ assistant: false, help: false });
  const session = useSession();

  useEffect(() => {
    const assistant = () => { setMode("assistant"); setStarted((current) => ({ ...current, assistant: true })); setOpen(true); };
    const help = () => { setMode("help"); setStarted((current) => ({ ...current, help: true })); setOpen(true); };
    window.addEventListener(OPEN_ASSISTANT_EVENT, assistant);
    window.addEventListener(OPEN_HELP_CENTER_EVENT, help);
    return () => {
      window.removeEventListener(OPEN_ASSISTANT_EVENT, assistant);
      window.removeEventListener(OPEN_HELP_CENTER_EVENT, help);
    };
  }, []);

  if (pathname?.startsWith("/assistant") || !session.user) return null;
  const allowed = session.user.permissions.ai_assistant !== false;
  if (!allowed && (!open || mode !== "help")) return null;

  return (
    <div style={{ position: "fixed", right: 20, bottom: 20, zIndex: 1000 }}>
      {open && (
        <div
          className="mb-3 overflow-hidden rounded-xl border border-gray-700 shadow-2xl"
          style={{ width: "min(420px, calc(100vw - 40px))", height: "min(640px, calc(100vh - 110px))" }}
        >
          {started.help && <div hidden={mode !== "help"} className="h-full"><HelpCenterChat allowed={allowed} /></div>}
          {started.assistant && allowed && <div hidden={mode !== "assistant"} className="h-full"><ChatInterface
            userId={session.user.id}
            organizationId={session.user.organizationId ?? undefined}
            compact
            className="h-full"
          /></div>}
        </div>
      )}
      <div className="flex justify-end">
        <button
          onClick={() => {
            if (open) { setOpen(false); setStarted({ assistant: false, help: false }); }
            else { setStarted((current) => ({ ...current, [mode]: true })); setOpen(true); }
          }}
          aria-label={`${open ? "Close" : "Open"} ${mode === "help" ? "Help Center" : "AI assistant"}`}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700"
        >
          {open ? <X size={24} /> : <MessageCircle size={24} />}
        </button>
      </div>
    </div>
  );
}
