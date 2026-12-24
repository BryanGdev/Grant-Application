"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { z } from "zod";
import { PipelineSchema, type PipelineItem } from "./pipeline";

type State = { identity: string; phase: "loading" | "ready" | "error"; items: PipelineItem[]; version: number; dirty: boolean; saving: boolean; error: string; conflict: boolean };
const initial: State = { identity: "", phase: "loading", items: [], version: 0, dirty: false, saving: false, error: "", conflict: false };
type Action =
  | { type: "loading"; identity: string }
  | { type: "loaded"; identity: string; items: PipelineItem[]; version: number }
  | { type: "loadError"; identity: string; error: string }
  | { type: "edit"; items: PipelineItem[] }
  | { type: "saving"; identity: string }
  | { type: "saved"; identity: string; version: number }
  | { type: "saveError"; identity: string; error: string; conflict: boolean };

function reducer(state: State, action: Action): State {
  if (action.type === "loading") return { ...initial, identity: action.identity };
  if ("identity" in action && action.identity !== state.identity) return state;
  switch (action.type) {
    case "loaded": return { ...state, phase: "ready", items: action.items, version: action.version, error: "" };
    case "loadError": return { ...state, phase: "error", error: action.error };
    case "edit": return { ...state, items: action.items, dirty: true };
    case "saving": return { ...state, saving: true, error: "" };
    case "saved": return { ...state, saving: false, dirty: false, version: action.version, error: "" };
    case "saveError": return { ...state, saving: false, error: action.error, conflict: action.conflict };
  }
}

const Load = z.object({ items: PipelineSchema, version: z.number().int().min(0) });
const Save = z.object({ version: z.number().int().positive() });

export function usePipeline(userId: string | undefined, organizationId: string | null | undefined, enabled: boolean) {
  const identity = enabled && userId && organizationId ? `${userId}:${organizationId}` : "";
  const [state, dispatch] = useReducer(reducer, initial);
  const [reloadCount, reload] = useReducer((count: number) => count + 1, 0);
  const saving = useRef<string | null>(null);
  const editPending = useRef(false);

  useEffect(() => {
    if (!state.dirty && !state.saving) editPending.current = false;
  }, [state.dirty, state.saving]);

  useEffect(() => {
    if (!identity) return;
    let active = true;
    editPending.current = false;
    dispatch({ type: "loading", identity });
    fetch("/api/pipeline", { cache: "no-store" }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load the pipeline.");
      return Load.parse(body);
    }).then((body) => { if (active) dispatch({ type: "loaded", identity, ...body }); })
      .catch((error) => { if (active) dispatch({ type: "loadError", identity, error: error instanceof Error ? error.message : "Could not load the pipeline." }); });
    return () => { active = false; };
  }, [identity, reloadCount]);

  const save = useCallback(async () => {
    if (state.identity !== identity || state.phase !== "ready" || !state.dirty || state.conflict || saving.current === identity) return;
    saving.current = identity;
    dispatch({ type: "saving", identity });
    try {
      const response = await fetch("/api/pipeline", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: state.items, version: state.version }) });
      const body = await response.json();
      if (!response.ok) { dispatch({ type: "saveError", identity, error: body.error || "Could not save the pipeline.", conflict: response.status === 409 }); return; }
      dispatch({ type: "saved", identity, version: Save.parse(body).version });
    } catch (error) {
      dispatch({ type: "saveError", identity, error: error instanceof Error ? error.message : "Could not save the pipeline.", conflict: false });
    } finally { if (saving.current === identity) saving.current = null; }
  }, [identity, state]);

  useEffect(() => {
    if (state.identity !== identity || !state.dirty || state.saving || state.error || state.conflict) return;
    const timer = setTimeout(() => { void save(); }, 100);
    return () => clearTimeout(timer);
  }, [identity, state, save]);

  useEffect(() => {
    if (state.identity !== identity || (!state.dirty && !state.saving)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [identity, state.identity, state.dirty, state.saving]);

  return {
    ...state,
    phase: state.identity === identity && identity ? state.phase : "loading" as const,
    items: state.identity === identity && identity ? state.items : [],
    error: state.identity === identity && identity ? state.error : "",
    edit: (items: PipelineItem[]) => {
      if (state.identity !== identity || state.phase !== "ready" || state.dirty || state.saving || state.error || editPending.current) return;
      const parsed = PipelineSchema.safeParse(items);
      if (!parsed.success) {
        dispatch({ type: "saveError", identity, error: "This opportunity or change contains invalid data and cannot be saved.", conflict: false });
        return;
      }
      editPending.current = true;
      dispatch({ type: "edit", items: parsed.data });
    },
    save,
    reload,
  };
}
