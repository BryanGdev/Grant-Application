"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { emptyProposalWorkspace, ProposalWorkspaceDraftSchema, type ProposalWorkspaceDraft } from "./proposal-workspace";
import { z } from "zod";

type State = {
  identity: string;
  phase: "loading" | "ready" | "error";
  draft: ProposalWorkspaceDraft;
  version: number;
  dirty: boolean;
  saving: boolean;
  error: string;
  conflict: boolean;
};

const initialState: State = {
  identity: "", phase: "loading", draft: emptyProposalWorkspace, version: 0,
  dirty: false, saving: false, error: "", conflict: false,
};

type Action =
  | { type: "loading"; identity: string }
  | { type: "loaded"; identity: string; draft: ProposalWorkspaceDraft; version: number }
  | { type: "loadError"; identity: string; error: string }
  | { type: "edit"; draft: ProposalWorkspaceDraft }
  | { type: "saving"; identity: string }
  | { type: "saved"; identity: string; draft: ProposalWorkspaceDraft; version: number }
  | { type: "saveError"; identity: string; error: string; conflict: boolean };

function reducer(state: State, action: Action): State {
  if (action.type === "loading") return { ...initialState, identity: action.identity };
  if ("identity" in action && action.identity !== state.identity) return state;
  switch (action.type) {
    case "loaded": return { ...state, phase: "ready", draft: action.draft, version: action.version, error: "" };
    case "loadError": return { ...state, phase: "error", error: action.error };
    case "edit": return { ...state, draft: action.draft, dirty: true };
    case "saving": return { ...state, saving: true, error: "" };
    case "saved": return { ...state, saving: false, version: action.version, dirty: JSON.stringify(state.draft) !== JSON.stringify(action.draft), error: "" };
    case "saveError": return { ...state, saving: false, dirty: true, error: action.error, conflict: action.conflict };
  }
}

const LoadResponse = z.object({ draft: ProposalWorkspaceDraftSchema.nullable(), version: z.number().int().min(0) });
const SaveResponse = z.object({ version: z.number().int().positive() });

export function useProposalWorkspace(userId: string | undefined, organizationId: string | null | undefined, enabled: boolean) {
  const identity = enabled && userId && organizationId ? `${userId}:${organizationId}` : "";
  const [state, dispatch] = useReducer(reducer, initialState);
  const [reloadCount, reload] = useReducer((count: number) => count + 1, 0);
  const saving = useRef<string | null>(null);

  useEffect(() => {
    if (!identity) return;
    let cancelled = false;
    dispatch({ type: "loading", identity });
    fetch("/api/proposal-workspace", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load the saved proposal.");
        return LoadResponse.parse(data);
      })
      .then((data) => {
        if (!cancelled) dispatch({ type: "loaded", identity, draft: data.draft ?? emptyProposalWorkspace, version: data.version });
      })
      .catch((error) => {
        if (!cancelled) dispatch({ type: "loadError", identity, error: error instanceof Error ? error.message : "Could not load the saved proposal." });
      });
    return () => { cancelled = true; };
  }, [identity, reloadCount]);

  const save = useCallback(async () => {
    if (state.identity !== identity || state.phase !== "ready" || !state.dirty || state.conflict || saving.current === identity) return;
    saving.current = identity;
    const snapshot = state.draft;
    dispatch({ type: "saving", identity });
    try {
      const response = await fetch("/api/proposal-workspace", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ draft: snapshot, version: state.version }),
      });
      const data = await response.json();
      if (!response.ok) {
        dispatch({ type: "saveError", identity, error: data.error || "Could not save the proposal.", conflict: response.status === 409 });
        return;
      }
      const result = SaveResponse.parse(data);
      dispatch({ type: "saved", identity, draft: snapshot, version: result.version });
    } catch (error) {
      dispatch({ type: "saveError", identity, error: error instanceof Error ? error.message : "Could not save the proposal.", conflict: false });
    } finally {
      if (saving.current === identity) saving.current = null;
    }
  }, [identity, state]);

  useEffect(() => {
    if (state.identity !== identity || !state.dirty || state.saving || state.error || state.conflict) return;
    const timer = setTimeout(() => { void save(); }, 800);
    return () => clearTimeout(timer);
  }, [identity, state.identity, state.dirty, state.saving, state.error, state.conflict, save]);

  useEffect(() => {
    if (state.identity !== identity || (!state.dirty && !state.saving)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [identity, state.identity, state.dirty, state.saving]);

  return {
    ...state,
    phase: state.identity === identity && identity ? state.phase : "loading" as const,
    edit: (draft: ProposalWorkspaceDraft) => dispatch({ type: "edit", draft }),
    save,
    reload,
  };
}
