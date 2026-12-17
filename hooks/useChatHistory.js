"use client";
import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "janus_chat_sessions_v1";

function createSession() {
  const now = Date.now();
  return {
    id: `s_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: "새 대화",
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
}

export function useChatHistory() {
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          setActiveId(parsed[0].id);
          setHydrated(true);
          return;
        }
      }
    } catch {}
    const initial = createSession();
    setSessions([initial]);
    setActiveId(initial.id);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    } catch {}
  }, [sessions, hydrated]);

  const activeSession = sessions.find((s) => s.id === activeId) || sessions[0] || null;
  const turns = activeSession ? activeSession.turns : [];

  const setTurns = useCallback(
    (updater) => {
      setSessions((prev) => {
        if (!prev.length) {
          const fresh = createSession();
          const nextTurns = typeof updater === "function" ? updater([]) : updater;
          const title = nextTurns[0]?.q ? nextTurns[0].q.slice(0, 26) : "새 대화";
          return [{ ...fresh, title, turns: nextTurns, updatedAt: Date.now() }];
        }
        const targetId = prev.some((s) => s.id === activeId) ? activeId : prev[0].id;
        return prev.map((s) => {
          if (s.id !== targetId) return s;
          const nextTurns = typeof updater === "function" ? updater(s.turns) : updater;
          const title =
            s.title === "새 대화" && nextTurns[0]?.q
              ? nextTurns[0].q.slice(0, 26)
              : nextTurns.length === 0
              ? "새 대화"
              : s.title;
          return { ...s, title, turns: nextTurns, updatedAt: Date.now() };
        });
      });
    },
    [activeId]
  );

  const newSession = useCallback(() => {
    const fresh = createSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
  }, []);

  const deleteSession = useCallback(
    (id) => {
      setSessions((prev) => {
        const rest = prev.filter((s) => s.id !== id);
        if (rest.length === 0) {
          const fresh = createSession();
          setActiveId(fresh.id);
          return [fresh];
        }
        if (id === activeId) setActiveId(rest[0].id);
        return rest;
      });
    },
    [activeId]
  );

  const renameSession = useCallback((id, nextTitle) => {
    const clean = String(nextTitle || "").trim().slice(0, 40);
    if (!clean) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: clean, updatedAt: Date.now() } : s))
    );
  }, []);

  const clearTurns = useCallback(() => {
    setTurns([]);
  }, [setTurns]);

  return {
    sessions,
    activeId: activeSession?.id || null,
    turns,
    hydrated,
    setTurns,
    newSession,
    selectSession: setActiveId,
    deleteSession,
    renameSession,
    clearTurns,
  };
}
