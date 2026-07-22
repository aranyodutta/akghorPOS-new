"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppState, MutationResult, StateAction } from "@/lib/types";

const OUTBOX_KEY = "llpos-order-outbox-v1";

export class ApiError extends Error {
  constructor(message: string, public status = 0, public code = "") {
    super(message);
  }
}

function readOutbox(): StateAction[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") as StateAction[];
    return Array.isArray(value) ? value.filter((item) => item.type === "CREATE_ORDER") : [];
  } catch {
    return [];
  }
}

function writeOutbox(actions: StateAction[]) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(actions));
}

async function requestState(action?: StateAction) {
  const response = await fetch("/api/state", {
    method: action ? "POST" : "GET",
    headers: action ? { "Content-Type": "application/json" } : undefined,
    body: action ? JSON.stringify(action) : undefined,
    cache: "no-store",
  });
  const payload = await response.json() as { state?: AppState; version?: number; result?: MutationResult; error?: string; code?: string };
  if (!response.ok || !payload.state) throw new ApiError(payload.error || "The POS could not connect.", response.status, payload.code);
  return payload as { state: AppState; version: number; result?: MutationResult };
}

export function useLlposState(pollMs = 2500) {
  const [state, setState] = useState<AppState | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
  const [outboxCount, setOutboxCount] = useState(() => typeof window === "undefined" ? 0 : readOutbox().length);
  const flushing = useRef(false);

  const accept = useCallback((payload: { state: AppState; version: number }) => {
    setState(payload.state);
    setVersion(payload.version);
    setError("");
    setOnline(true);
  }, []);

  const refresh = useCallback(async (quiet = false) => {
    try {
      accept(await requestState());
    } catch (caught) {
      setOnline(false);
      if (!quiet) setError(caught instanceof Error ? caught.message : "The POS could not connect.");
    } finally {
      setLoading(false);
    }
  }, [accept]);

  const mutate = useCallback(async (action: StateAction) => {
    const payload = await requestState(action);
    accept(payload);
    return payload.result || {};
  }, [accept]);

  const queueOrder = useCallback((action: Extract<StateAction, { type: "CREATE_ORDER" }>) => {
    const actions = readOutbox();
    if (!actions.some((candidate) => candidate.type === "CREATE_ORDER" && candidate.payload.clientRequestId === action.payload.clientRequestId)) {
      actions.push(action);
      writeOutbox(actions);
    }
    setOutboxCount(actions.length);
    setOnline(false);
  }, []);

  const flushOutbox = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      const actions = readOutbox();
      const remaining: StateAction[] = [];
      for (const action of actions) {
        try {
          const payload = await requestState(action);
          accept(payload);
        } catch (caught) {
          if (caught instanceof ApiError && caught.status >= 400 && caught.status < 500) {
            setError(`An offline order needs attention: ${caught.message}`);
            remaining.push(action);
          } else {
            remaining.push(action);
          }
        }
      }
      writeOutbox(remaining);
      setOutboxCount(remaining.length);
    } finally {
      flushing.current = false;
    }
  }, [accept]);

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => void refresh(true), pollMs);
    const onOnline = () => { setOnline(true); void flushOutbox(); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushOutbox, pollMs, refresh]);

  return { state, version, loading, error, online, outboxCount, refresh, mutate, queueOrder, flushOutbox };
}
