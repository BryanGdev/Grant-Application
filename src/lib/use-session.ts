"use client";

import { useCallback, useEffect, useState } from "react";

export type ClientUser = {
  id: string; email: string; name: string; role: "user" | "admin" | "superadmin";
  organizationId: string | null; organizationName: string | null;
  permissions: Record<string, boolean>; impersonatedBy?: { id: string; name: string } | null;
};

async function fetchSession(): Promise<ClientUser | null> {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (!res.ok) throw new Error(`Session lookup failed (${res.status}).`);
  const data = await res.json();
  return data.user ?? null;
}

export function useSession() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      setUser(await fetchSession());
      setError("");
    } catch (error) {
      console.error("Could not load session:", error);
      setUser(null);
      setError("Could not check your session. Please try again.");
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    let active = true;
    fetchSession()
      .then((currentUser) => { if (active) { setUser(currentUser); setError(""); } })
      .catch((error) => { console.error("Could not load session:", error); if (active) { setUser(null); setError("Could not check your session. Please try again."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return { user, loading, error, refresh };
}
