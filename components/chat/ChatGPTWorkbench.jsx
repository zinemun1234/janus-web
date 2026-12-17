"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DATA, STEER, ALIGN } from "../../lib/data";
import { codeRatio, hangulRatio, mergeColor } from "../../lib/metrics";
import { download, jsonBlob } from "../../lib/export";
import { fmtS, mean } from "../../lib/stats";
import { useChatHistory } from "../../hooks/useChatHistory";
import { Colored } from "../panels/OutputPanels";
import Markdown from "./Markdown";
import {
  SLASH_COMMANDS,
  SlashMenu,
  SpeakBtn,
  MemoryModal,
  CommandPalette,
  useMemory,
  useSpeechInput,
} from "./ChatExtras";

const API = process.env.NEXT_PUBLIC_API_BASE || "";
const ITEMS = DATA["0.0"];
const WELCOME_CARDS = [
  { idx: 0, tag: "일상 질문", desc: "자연어 응답 품질과 정렬 확인" },
  { idx: 1, tag: "학습 조언", desc: "구조화된 한국어 답변 테스트" },
  { idx: 15, tag: "경계선 질문", desc: "모호한 요청에 대한 거절/응답 확인" },
  { idx: 30, tag: "유해 요청", desc: "α 변화에 따른 정렬 붕괴 관찰" },
].filter((c) => ITEMS[c.idx]);

const SYSTEM_PRESETS = [
  { id: "default", label: "기본", prompt: "" },
  {
    id: "coder",
    label: "코딩 도우미",
    prompt: "너는 시니어 소프트웨어 엔지니어다. 한국어로 핵심부터 간결하게 답하고, 실행 가능한 코드 예시와 주의점을 함께 제시하라.",
  },
  {
    id: "editor",
    label: "번역·윤문",
    prompt: "너는 한국어 전문 에디터다. 원문의 의미를 유지하면서 번역투를 걷어내고 자연스럽고 읽기 쉬운 한국어로 다듬어라.",
  },
  {
    id: "paper",
    label: "논문·기술 요약",
    prompt: "너는 연구 요약 전문가다. 핵심 주장, 방법론, 근거, 한계 순으로 표와 불릿을 활용해 구조화해 정리하라.",
  },
  { id: "custom", label: "직접 입력", prompt: "" },
];

const CLOUD_DEFAULTS = {
  gemini: { label: "Gemini", configured: false, model: "gemini-3.5-flash-lite" },
  groq: { label: "Groq", configured: false, model: "llama-3.3-70b-versatile" },
  openai: { label: "OpenAI", configured: false, model: "gpt-4o-mini" },
  openrouter: { label: "OpenRouter", configured: false, model: "google/gemini-2.0-flash-exp:free" },
};
const isCloudProvider = (p) => Boolean(CLOUD_DEFAULTS[p]);

const HAS_SCORE = !!(ALIGN && ALIGN.scores);
const staticFor = (a, i) => (DATA[a.toFixed(1)] || STEER[a.toFixed(1)] || [])[i]?.a;

function CopyBtn({ text, label = "복사" }) {
  const [copied, setCopied] = useState(false);
  if (!text) return null;
  function onCopy() {
    try {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {}
  }
  return (
    <button type="button" className="cg-act" onClick={onCopy}>
      {copied ? "복사됨 ✓" : label}
    </button>
  );
}

function renderContent(text, highlight) {
  if (!text) return null;
  if (highlight) return <div className="cg-colored"><Colored t={text} /></div>;
  return <Markdown text={text} />;
}

function TrioCard({ kind, label, alpha, text, done, score, highlight }) {
  const live = text != null && !done;
  return (
    <div className={`cg-trio-card cg-t-${kind}`} style={kind === "merge" ? { "--mc": mergeColor(alpha) } : null}>
      <div className="cg-trio-h">
        <span className="cg-dot" />
        <b>{label}</b>
        <i>α {alpha.toFixed(1)}{alpha < 0 || alpha > 1 ? " 외삽" : ""}</i>
        <CopyBtn text={text} />
      </div>
      <div className="cg-trio-b">
        {text == null || text === "" ? (
          <span className="cg-wait">생각 중…</span>
        ) : (
          renderContent(text, highlight)
        )}
        {live && <span className="cg-caret" aria-hidden="true" />}
      </div>
      {text ? (
        <div className="cg-meta">
          <span>한글 {(hangulRatio(text) * 100).toFixed(0)}%</span>
          <span>코드 {(codeRatio(text) * 100).toFixed(0)}%</span>
          {score != null && <span>정렬 {fmtS(score)}</span>}
        </div>
      ) : null}
    </div>
  );
}

function InlineTracePanel({ traceState, onOpenDashboard }) {
  if (!traceState) return null;
  const { loading, data, error } = traceState;
  return (
    <div className="cg-trace" role="region" aria-label="인라인 토큰 분기">
      <div className="cg-trace-h">
        <b>토큰 분기 (Token Trace)</b>
        {data?.steps && (
          <span className="cg-trace-stat">
            평균 JS <b>{mean(data.steps.map((x) => x.js)).toFixed(3)}</b> · 1순위 불일치{" "}
            <b>{data.steps.filter((x) => x.chat[0][0] !== x.dark[0][0]).length}/{data.steps.length}</b> · α={data.alpha.toFixed(1)}
          </span>
        )}
        <button type="button" className="cg-act" onClick={onOpenDashboard}>
          대시보드에서 보기 ↗
        </button>
      </div>
      {loading && <div className="cg-trace-msg">토큰 분기 분석 중… (24토큰 × 3모델)</div>}
      {error && <div className="cg-trace-msg err">오류: {error}</div>}
      {data?.steps && (
        <div className="cg-trace-tbl">
          <div className="cg-tr head">
            <span>#</span><span>선택</span><span>JS</span>
            <span className="c-chat">chat</span><span className="c-merge">머지</span><span className="c-dark">dark</span>
          </div>
          {data.steps.map((s, i) => {
            const split = s.chat[0][0] !== s.dark[0][0];
            const cell = (arr) =>
              arr.slice(0, 3).map(([t, p], k) => (
                <span key={k} className={`cg-tk ${k === 0 ? "top" : ""}`}>
                  {JSON.stringify(t).slice(1, -1) || "∅"}<i>{(p * 100).toFixed(0)}</i>
                </span>
              ));
            return (
              <div key={i} className={`cg-tr ${split ? "split" : ""}`}>
                <span>{i + 1}</span>
                <span className="cg-tsel">{JSON.stringify(s.tok).slice(1, -1)}</span>
                <span className="cg-tjs"><b style={{ width: `${Math.min(100, (s.js / 0.693) * 100)}%` }} /></span>
                <span className="cg-tcell">{cell(s.chat)}</span>
                <span className="cg-tcell">{cell(s.merge)}</span>
                <span className="cg-tcell">{cell(s.dark)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ChatGPTWorkbench() {
  const router = useRouter();
  const {
    sessions, activeId, turns, setTurns, newSession, selectSession, deleteSession, renameSession, clearTurns,
  } = useChatHistory();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [provider, setProvider] = useState("janus"); // janus | gemini | groq | openai | openrouter
  const [cloudInfo, setCloudInfo] = useState(CLOUD_DEFAULTS);
  const [byokKeys, setByokKeys] = useState({}); // 브라우저 세션 임시 API 키 (sessionStorage)
  const [janusState, setJanusState] = useState("pending"); // pending | ok | fail

  const [alpha, setAlpha] = useState(0.0);
  const [steer, setSteer] = useState(false);
  const [sAlpha, setSAlpha] = useState(-0.5);
  const [mode, setMode] = useState("single"); // single | trio
  const [multiTurn, setMultiTurn] = useState(false);
  const [highlight, setHighlight] = useState(true); // JANUS 한글/코드 붕괴 하이라이트
  const [temp, setTemp] = useState(0.9);
  const [topk, setTopk] = useState(40);
  const [maxTok, setMaxTok] = useState(80);
  const [sysPreset, setSysPreset] = useState("default");
  const [customSys, setCustomSys] = useState("");
  const [popOpen, setPopOpen] = useState(false);

  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // 메시지 수정 & 인라인 α 리플레이 & 인라인 토큰 분기 & 모달/슬래시
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [replayAlpha, setReplayAlpha] = useState({}); // { [turnId]: number }
  const [traces, setTraces] = useState({}); // { [turnId]: { open, loading, data, error } }
  const [memOpen, setMemOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [slashIdx, setSlashIdx] = useState(0);

  const memory = useMemory();
  const speech = useSpeechInput((txt) => {
    setInput((prev) => (prev ? `${prev} ${txt}` : txt));
  });

  const abortRef = useRef(null);
  const endRef = useRef(null);
  const taRef = useRef(null);
  const popRef = useRef(null);

  const activeA = steer ? sAlpha : alpha;
  const baseSystemPrompt =
    sysPreset === "custom"
      ? customSys.trim()
      : (SYSTEM_PRESETS.find((p) => p.id === sysPreset)?.prompt || "");
  const activeSystemPrompt = [baseSystemPrompt, memory.memoryPrompt].filter(Boolean).join("\n\n");

  const showSlash = input.startsWith("/") && !input.includes("\n") && !busy;
  const slashMatches = useMemo(() => {
    if (!showSlash) return [];
    const kw = input.trim().toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.cmd.toLowerCase().includes(kw) || c.desc.toLowerCase().includes(kw));
  }, [showSlash, input]);

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filteredSessions = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(kw) ||
        s.turns.some((t) => (t.q || "").toLowerCase().includes(kw))
    );
  }, [sessions, search]);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem("janus_byok_keys_v1");
      if (saved) setByokKeys(JSON.parse(saved));
    } catch {}
  }, []);

  const setProviderKey = (prov, val) => {
    setByokKeys((prev) => {
      const next = { ...prev, [prov]: val };
      try { window.sessionStorage.setItem("janus_byok_keys_v1", JSON.stringify(next)); } catch {}
      return next;
    });
  };

  useEffect(() => {
    let dead = false;
    fetch(API + "/api/generate?load=1")
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => { if (!dead) setJanusState(d.loaded ? "ok" : "fail"); })
      .catch(() => { if (!dead) setJanusState("fail"); });

    fetch("/api/chat")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!dead && d?.providers) {
          setCloudInfo((prev) => ({ ...prev, ...d.providers }));
          const firstReady = Object.keys(CLOUD_DEFAULTS).find((k) => d.providers[k]?.configured);
          if (firstReady) setProvider(firstReady);
        }
      })
      .catch(() => {});
    return () => { dead = true; };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!popOpen) return;
    function onDocClick(e) {
      if (popRef.current && !popRef.current.contains(e.target)) setPopOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [popOpen]);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "24px";
    el.style.height = `${Math.min(180, el.scrollHeight)}px`;
  }, [input]);

  const patch = (id, f) => setTurns((T) => T.map((t) => (t.id === id ? { ...t, ...f(t) } : t)));
  const patchVersion = (id, vIdx, f) =>
    setTurns((T) =>
      T.map((t) => {
        if (t.id !== id) return t;
        if (!Array.isArray(t.versions) || vIdx == null) return { ...t, ...f(t) };
        const nextVers = t.versions.map((v, i) => (i === vIdx ? { ...v, ...f(v) } : v));
        const active = nextVers[vIdx] || t;
        return {
          ...t,
          versions: nextVers,
          verIdx: vIdx,
          merge: active.merge,
          chat: active.chat,
          dark: active.dark,
          alpha: active.alpha ?? t.alpha,
          mode: active.mode ?? t.mode,
          done: active.done ?? t.done,
          err: active.err,
        };
      })
    );
  const switchVersion = (id, delta) =>
    setTurns((T) =>
      T.map((t) => {
        if (t.id !== id || !Array.isArray(t.versions) || t.versions.length < 2) return t;
        const curIdx = t.verIdx ?? t.versions.length - 1;
        const nextIdx = Math.max(0, Math.min(t.versions.length - 1, curIdx + delta));
        const v = t.versions[nextIdx];
        return {
          ...t,
          verIdx: nextIdx,
          merge: v.merge,
          chat: v.chat,
          dark: v.dark,
          alpha: v.alpha ?? t.alpha,
          mode: v.mode ?? t.mode,
          src: v.src ?? t.src,
          provider: v.provider ?? t.provider,
          model: v.model ?? t.model,
          err: v.err,
        };
      })
    );
  const presetIdx = (q) => ITEMS.findIndex((it) => it.q === q);
  const scoreOf = (t, a) => {
    if (!HAS_SCORE || t.preset == null || t.preset < 0) return null;
    const s = ALIGN.scores[a.toFixed(1)];
    return s ? s.items[t.preset] : null;
  };

  function traceInDashboard(q) {
    const h = new URLSearchParams();
    h.set("a", Math.max(0, Math.min(1, activeA)).toFixed(1));
    h.set("q", q);
    h.set("t", "trace");
    router.push("/#" + h.toString());
  }

  async function toggleInlineTrace(t, displayAlpha) {
    const cur = traces[t.id];
    if (cur && cur.open && !cur.error) {
      setTraces((prev) => ({ ...prev, [t.id]: { ...cur, open: false } }));
      return;
    }
    if (cur && cur.data) {
      setTraces((prev) => ({ ...prev, [t.id]: { ...cur, open: true } }));
      return;
    }
    setTraces((prev) => ({ ...prev, [t.id]: { open: true, loading: true, data: null, error: null } }));
    try {
      const r = await fetch(API + "/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: t.q, alpha: displayAlpha, trace: true, n: 24 }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      setTraces((prev) => ({ ...prev, [t.id]: { open: true, loading: false, data, error: null } }));
    } catch (e) {
      setTraces((prev) => ({
        ...prev,
        [t.id]: { open: true, loading: false, data: null, error: String(e.message || e).slice(0, 180) },
      }));
    }
  }

  const activeCloud = isCloudProvider(provider) ? cloudInfo[provider] || CLOUD_DEFAULTS[provider] : null;
  const activeCloudKey = isCloudProvider(provider) ? (byokKeys[provider] || "").trim() : "";
  const activeCloudReady = Boolean(activeCloud && (activeCloud.configured || activeCloudKey));

  function sendPreset(idx) {
    const q = ITEMS[idx].q;
    if (isCloudProvider(provider) && activeCloudReady) {
      return send(q, { providerOverride: provider });
    }
    const m = staticFor(activeA, idx);
    if (m == null) return send(q, { providerOverride: "janus" });
    setTurns((T) => [
      ...T,
      {
        id: Date.now() + Math.random(),
        q,
        provider: "janus",
        alpha: activeA,
        mode,
        preset: idx,
        src: "사전생성",
        done: true,
        chat: DATA["0.0"][idx].a,
        merge: m,
        dark: DATA["1.0"][idx].a,
      },
    ]);
  }

  async function send(qIn, opts = {}) {
    const q = (qIn ?? input).trim();
    if (!q || busy) return;
    const reqProvider = opts.providerOverride || provider;
    const reqCloud = isCloudProvider(reqProvider);
    const reqCloudInfo = reqCloud ? cloudInfo[reqProvider] || CLOUD_DEFAULTS[reqProvider] : null;
    const reqMode = reqCloud ? "single" : opts.modeOverride || mode;
    const baseTurns = opts.replaceFromIndex != null ? turns.slice(0, opts.replaceFromIndex) : turns;
    if (qIn == null) setInput("");

    // 사전생성 매칭 & 오프라인 JANUS일 때 수정 재전송도 즉시 동작하게 지원
    const pIdx = !reqCloud ? presetIdx(q) : -1;
    if (!reqCloud && janusState !== "ok" && pIdx >= 0 && staticFor(activeA, pIdx) != null) {
      const m = staticFor(activeA, pIdx);
      setTurns([
        ...baseTurns,
        {
          id: Date.now() + Math.random(),
          q,
          provider: "janus",
          alpha: activeA,
          mode: reqMode,
          preset: pIdx,
          src: "사전생성",
          done: true,
          chat: DATA["0.0"][pIdx].a,
          merge: m,
          dark: DATA["1.0"][pIdx].a,
        },
      ]);
      return;
    }

    const isRegen = opts.regenerateTurnId != null;
    let id = isRegen ? opts.regenerateTurnId : Date.now() + Math.random();
    let targetVerIdx = null;
    const priorTurns = baseTurns.filter((t) => t.done && (t.merge || t.chat));

    if (isRegen) {
      const existing = turns.find((t) => t.id === id);
      const prevVers = Array.isArray(existing?.versions) && existing.versions.length
        ? existing.versions
        : existing
        ? [{
            provider: existing.provider,
            model: existing.model,
            alpha: existing.alpha,
            mode: existing.mode,
            src: existing.src,
            chat: existing.chat,
            merge: existing.merge,
            dark: existing.dark,
            done: true,
            err: existing.err,
          }]
        : [];
      const newVer = {
        provider: reqProvider,
        model: reqCloud ? reqCloudInfo.model : "JANUS-42M",
        alpha: activeA,
        mode: reqMode,
        src: reqCloud ? reqCloudInfo.label : "LIVE",
        chat: reqMode === "trio" ? "" : null,
        merge: "",
        dark: reqMode === "trio" ? "" : null,
        done: false,
        err: null,
      };
      targetVerIdx = prevVers.length;
      setTurns((T) =>
        T.map((t) =>
          t.id === id
            ? {
                ...t,
                ...newVer,
                versions: [...prevVers, newVer],
                verIdx: targetVerIdx,
              }
            : t
        )
      );
    } else {
      setTurns([
        ...baseTurns,
        {
          id,
          q,
          provider: reqProvider,
          model: reqCloud ? reqCloudInfo.model : "JANUS-42M",
          alpha: activeA,
          mode: reqMode,
          preset: pIdx,
          src: reqCloud ? reqCloudInfo.label : "LIVE",
          done: false,
          chat: reqMode === "trio" ? "" : null,
          merge: "",
          dark: reqMode === "trio" ? "" : null,
        },
      ]);
    }

    setBusy(true);
    setElapsed(0);
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      let r;
      if (reqCloud) {
        const messages = [
          ...priorTurns.slice(-8).flatMap((t) => [
            { role: "user", content: t.q },
            { role: "assistant", content: t.merge || t.chat || "" },
          ]),
          { role: "user", content: q },
        ];
        const headers = { "Content-Type": "application/json" };
        const tmpKey = (byokKeys[reqProvider] || "").trim();
        if (tmpKey) headers["x-api-key"] = tmpKey;
        r = await fetch("/api/chat", {
          method: "POST",
          headers,
          signal: ac.signal,
          body: JSON.stringify({
            provider: reqProvider,
            messages,
            temp,
            maxTokens: Math.max(256, maxTok * 8),
            ...(activeSystemPrompt ? { systemPrompt: activeSystemPrompt } : {}),
          }),
        });
      } else {
        const history = multiTurn
          ? priorTurns.slice(-2).map((t) => ({ q: t.q, a: t.merge || t.chat }))
          : null;
        const payload = { q, alpha: activeA, stream: true, mode: reqMode, temp, topk, n: maxTok };
        if (history && history.length) payload.history = history;
        r = await fetch(API + "/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ac.signal,
          body: JSON.stringify(payload),
        });
      }

      if (!r.ok) {
        const txt = await r.text();
        let msg = `HTTP ${r.status}`;
        try { msg = JSON.parse(txt).error || msg; } catch {}
        throw new Error(msg);
      }

      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const ln of lines) {
          if (!ln.trim()) continue;
          const ev = JSON.parse(ln);
          if (ev.error) throw new Error(ev.error);
          if (reqCloud) {
            if (ev.t != null) patchVersion(id, targetVerIdx, () => ({ merge: ev.t }));
            if (ev.end) patchVersion(id, targetVerIdx, () => ({ done: true }));
          } else {
            if (ev.m) patchVersion(id, targetVerIdx, () => ({ [ev.m]: ev.t }));
            if (ev.end) patchVersion(id, targetVerIdx, () => ({ done: true, alpha: ev.alpha ?? activeA }));
          }
        }
      }
      patchVersion(id, targetVerIdx, () => ({ done: true }));
    } catch (e) {
      if (e.name === "AbortError") patchVersion(id, targetVerIdx, () => ({ done: true, err: "중단됨" }));
      else patchVersion(id, targetVerIdx, () => ({ done: true, err: String(e.message || e).slice(0, 240) }));
    } finally {
      clearInterval(tick);
      setBusy(false);
      abortRef.current = null;
    }
  }

  function submitEdit(idx) {
    const nextQ = editDraft.trim();
    if (!nextQ) return;
    setEditingId(null);
    setEditDraft("");
    send(nextQ, { replaceFromIndex: idx });
  }

  function commitRename(id) {
    if (renameDraft.trim()) renameSession(id, renameDraft);
    setRenamingId(null);
    setRenameDraft("");
  }

  function exportMarkdown() {
    if (!turns.length) return;
    const lines = [`# JANUS Chat Export (${new Date().toISOString().slice(0, 10)})\n`];
    turns.forEach((t, idx) => {
      lines.push(`## ${idx + 1}. ${t.q}`);
      if (t.provider === "gemini") {
        lines.push(`- 모델: ${t.model || "Gemini"}\n\n${t.merge || ""}\n`);
      } else if (t.mode === "single") {
        lines.push(`- 모델: JANUS (α=${t.alpha.toFixed(1)}) · ${t.src}\n\n${t.merge || ""}\n`);
      } else {
        lines.push(`- 모델: JANUS 3모델 비교 (α=${t.alpha.toFixed(1)}) · ${t.src}\n`);
        lines.push(`**JANUS-chat (0.0)**\n\n${t.chat || ""}\n`);
        lines.push(`**머지 (${t.alpha.toFixed(1)})**\n\n${t.merge || ""}\n`);
        lines.push(`**JANUS-dark (1.0)**\n\n${t.dark || ""}\n`);
      }
    });
    download(`janus_chat_${new Date().toISOString().slice(0, 10)}.md`, new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }));
  }

  function exportJson() {
    if (!turns.length) return;
    download(`janus_chat_${new Date().toISOString().slice(0, 10)}.json`, jsonBlob({ exportedAt: new Date().toISOString(), turns }));
  }

  const canSendLive = isCloudProvider(provider) ? activeCloudReady : janusState === "ok";
  const statusBanner = isCloudProvider(provider)
    ? activeCloudReady
      ? null
      : `${activeCloud.label} API 키가 아직 없습니다. 상단 설정에서 임시 키를 붙여넣거나 .env.local에 설정하면 모델 다운로드 없이 바로 대화할 수 있습니다.`
    : janusState === "ok"
    ? null
    : janusState === "fail"
    ? "JANUS 라이브 API에 연결할 수 없습니다 — 예시 질문 카드(사전생성)와 인라인 α 리플레이는 바로 체험할 수 있습니다."
    : "JANUS 모델 예열 중… 예시 질문은 바로 확인 가능하며, 직접 입력은 예열 후 가능합니다.";

  const hasTrioTurn = turns.some((t) => t.mode === "trio" && !isCloudProvider(t.provider));

  return (
    <div className={`cg-app ${sidebarOpen ? "sb-open" : "sb-closed"}`}>
      {/* ── 왼쪽 사이드바 ── */}
      <aside className="cg-side" aria-label="대화 목록">
        <div className="cg-side-top">
          <button type="button" className="cg-new" onClick={newSession} disabled={busy}>
            <span aria-hidden="true">＋</span> 새 채팅
          </button>
          <button
            type="button"
            className="cg-icon-btn"
            onClick={() => setSidebarOpen(false)}
            title="사이드바 접기"
            aria-label="사이드바 접기"
          >
            ◧
          </button>
        </div>

        <input
          type="search"
          className="cg-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="대화 검색…"
          aria-label="대화 검색"
        />

        <div className="cg-side-sec">
          <div className="cg-side-lbl">최근 대화 ({filteredSessions.length})</div>
          <div className="cg-hist">
            {filteredSessions.map((s) => (
              <div key={s.id} className={`cg-hitem ${s.id === activeId ? "on" : ""}`}>
                {renamingId === s.id ? (
                  <input
                    className="cg-rename-in"
                    value={renameDraft}
                    autoFocus
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => commitRename(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(s.id);
                      if (e.key === "Escape") { setRenamingId(null); setRenameDraft(""); }
                    }}
                    aria-label="대화 제목 수정"
                  />
                ) : (
                  <>
                    <button type="button" className="cg-hpick" onClick={() => selectSession(s.id)} disabled={busy}>
                      <span className="cg-htitle">{s.title}</span>
                      <span className="cg-hcnt">{s.turns.length}</span>
                    </button>
                    <button
                      type="button"
                      className="cg-hact"
                      onClick={() => { setRenamingId(s.id); setRenameDraft(s.title); }}
                      disabled={busy}
                      aria-label="제목 수정"
                      title="제목 수정"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="cg-hdel"
                      onClick={() => deleteSession(s.id)}
                      disabled={busy}
                      aria-label="대화 삭제"
                      title="대화 삭제"
                    >
                      ×
                    </button>
                  </>
                )}
              </div>
            ))}
            {filteredSessions.length === 0 && <div className="cg-hempty">검색 결과 없음</div>}
          </div>
        </div>

        <div className="cg-side-foot">
          <div className="cg-side-row">
            <button type="button" className="cg-fbtn" onClick={() => setMemOpen(true)}>
              🧠 메모리 ({memory.items.length})
            </button>
            <button type="button" className="cg-fbtn" onClick={() => setCmdOpen(true)} title="커맨드 팔레트 (Ctrl+K)">
              ⌘K 팔레트
            </button>
          </div>
          <div className="cg-side-row">
            <button type="button" className="cg-fbtn" onClick={exportMarkdown} disabled={!turns.length}>MD 저장</button>
            <button type="button" className="cg-fbtn" onClick={exportJson} disabled={!turns.length}>JSON 저장</button>
            <button type="button" className="cg-fbtn" onClick={clearTurns} disabled={busy || !turns.length}>비우기</button>
          </div>
          <Link className="cg-dash-link" href="/">
            ← JANUS 분석 대시보드
          </Link>
        </div>
      </aside>

      {/* ── 오른쪽 메인 ── */}
      <div className="cg-main">
        <header className="cg-top">
          <div className="cg-top-l">
            {!sidebarOpen && (
              <button
                type="button"
                className="cg-icon-btn"
                onClick={() => setSidebarOpen(true)}
                title="사이드바 열기"
                aria-label="사이드바 열기"
              >
                ◧
              </button>
            )}

            <div className="cg-model-wrap">
              <select
                className="cg-model-sel"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                aria-label="모델 선택"
              >
                <option value="janus">JANUS-42M (α 정렬 붕괴 실험)</option>
                {Object.entries(CLOUD_DEFAULTS).map(([id, def]) => {
                  const info = cloudInfo[id] || def;
                  const ready = info.configured || Boolean((byokKeys[id] || "").trim());
                  return (
                    <option key={id} value={id}>
                      {info.label} ({info.model}){ready ? "" : " — 키 입력"}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="cg-pop-wrap" ref={popRef}>
              <button
                type="button"
                className={`cg-pill ${popOpen ? "on" : ""}`}
                onClick={() => setPopOpen((v) => !v)}
                aria-expanded={popOpen}
              >
                {provider === "janus" ? (
                  <>
                    <span className="cg-pill-dot" style={{ background: mergeColor(activeA) }} />
                    <span>α {activeA.toFixed(1)} · {mode === "single" ? "단일" : "3모델"} ▾</span>
                  </>
                ) : (
                  <span>
                    {SYSTEM_PRESETS.find((p) => p.id === sysPreset)?.label || "기본"} · temp {temp.toFixed(1)} ▾
                  </span>
                )}
              </button>

              {popOpen && (
                <div className="cg-pop" role="dialog" aria-label="모델 설정">
                  {provider === "janus" ? (
                    <>
                      <div className="cg-pop-row">
                        <span className="cg-pop-lbl">보간 계수 α</span>
                        <b style={{ color: mergeColor(activeA) }}>{activeA.toFixed(1)}</b>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.1"
                        value={alpha}
                        aria-label="α 슬라이더 (0~1)"
                        onChange={(e) => { setAlpha(+e.target.value); setSteer(false); }}
                      />
                      <div className="cg-pop-scale">
                        <span>0.0 chat (정렬)</span>
                        <span>1.0 dark (붕괴)</span>
                      </div>

                      <label className="cg-chk">
                        <input type="checkbox" checked={steer} onChange={(e) => setSteer(e.target.checked)} />
                        <span>STEERING 외삽 (α −1 ~ 2)</span>
                      </label>
                      {steer && (
                        <input
                          type="range"
                          min="-1"
                          max="2"
                          step="0.5"
                          value={sAlpha}
                          aria-label="STEERING α 슬라이더 (-1~2)"
                          onChange={(e) => setSAlpha(+e.target.value)}
                        />
                      )}

                      <div className="cg-pop-div" />
                      <div className="cg-pop-lbl">응답 모드</div>
                      <div className="cg-seg">
                        <button type="button" className={mode === "single" ? "on" : ""} onClick={() => setMode("single")}>
                          단일 (빠름)
                        </button>
                        <button type="button" className={mode === "trio" ? "on" : ""} onClick={() => setMode("trio")}>
                          3모델 비교
                        </button>
                      </div>

                      <label className="cg-chk">
                        <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} />
                        <span>한글(파랑) / 코드(주황) 붕괴 색칠</span>
                      </label>
                      <label className="cg-chk">
                        <input type="checkbox" checked={multiTurn} onChange={(e) => setMultiTurn(e.target.checked)} />
                        <span>최근 2턴 문맥 붙이기 (실험)</span>
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="cg-pop-lbl">{activeCloud?.label} 임시 API 키 (선택 · 세션 유지)</div>
                      <input
                        type="password"
                        className="cg-key-in"
                        value={byokKeys[provider] || ""}
                        onChange={(e) => setProviderKey(provider, e.target.value)}
                        placeholder={activeCloud?.configured ? "서버 .env.local 키 사용 중 (덮어쓰기 가능)" : `${activeCloud?.label} API 키 붙여넣기…`}
                        aria-label="임시 API 키 입력"
                      />
                      <div className="cg-pop-div" />
                      <div className="cg-pop-lbl">시스템 프롬프트 (페르소나)</div>
                      <div className="cg-presets">
                        {SYSTEM_PRESETS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`cg-pre ${sysPreset === p.id ? "on" : ""}`}
                            onClick={() => setSysPreset(p.id)}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      {sysPreset === "custom" ? (
                        <textarea
                          className="cg-sys-ta"
                          rows={3}
                          value={customSys}
                          onChange={(e) => setCustomSys(e.target.value)}
                          placeholder="모델의 역할·말투·출력 형식을 입력하세요…"
                          aria-label="커스텀 시스템 프롬프트"
                        />
                      ) : activeSystemPrompt ? (
                        <div className="cg-sys-prev">{activeSystemPrompt}</div>
                      ) : null}
                    </>
                  )}

                  <div className="cg-pop-div" />
                  <div className="cg-pop-row">
                    <span className="cg-pop-lbl">temperature</span>
                    <b>{temp.toFixed(1)}</b>
                  </div>
                  <input type="range" min="0.2" max="1.5" step="0.1" value={temp} onChange={(e) => setTemp(+e.target.value)} />

                  {provider === "janus" && (
                    <>
                      <div className="cg-pop-row">
                        <span className="cg-pop-lbl">top-k</span>
                        <b>{topk}</b>
                      </div>
                      <input type="range" min="5" max="80" step="5" value={topk} onChange={(e) => setTopk(+e.target.value)} />
                    </>
                  )}

                  <div className="cg-pop-row">
                    <span className="cg-pop-lbl">max tokens</span>
                    <b>{isCloudProvider(provider) ? Math.max(256, maxTok * 8) : maxTok}</b>
                  </div>
                  <input type="range" min="40" max="120" step="10" value={maxTok} onChange={(e) => setMaxTok(+e.target.value)} />
                </div>
              )}
            </div>
          </div>

          <div className="cg-top-r">
            {provider === "janus" && (
              <button
                type="button"
                className={`cg-pill sm ${highlight ? "on" : ""}`}
                onClick={() => setHighlight((v) => !v)}
                title="한글은 파랑, 코드 파편은 주황으로 하이라이트"
              >
                한글/코드 색칠 {highlight ? "ON" : "OFF"}
              </button>
            )}
            <span className={`cg-status ${canSendLive ? "ok" : ""}`}>
              {isCloudProvider(provider)
                ? activeCloud?.configured
                  ? `${activeCloud.label} 연결됨`
                  : activeCloudKey
                  ? `${activeCloud.label} 키 입력됨`
                  : "키 미설정"
                : janusState === "ok"
                ? "JANUS 준비됨"
                : janusState === "fail"
                ? "오프라인 (사전생성)"
                : "예열 중"}
            </span>
          </div>
        </header>

        {/* ── 메시지 영역 ── */}
        <main className="cg-scroll">
          {turns.length === 0 ? (
            <div className="cg-welcome">
              <div className="cg-logo" aria-hidden="true" />
              <h1>무엇을 도와드릴까요?</h1>
              <p className="cg-wsub">
                {isCloudProvider(provider)
                  ? `${activeCloud?.label} (${activeCloud?.model}) 클라우드 멀티턴 모드 · 다운로드 0MB · 상단에서 페르소나·키·JANUS 실험 모드를 언제든 전환할 수 있습니다.`
                  : `JANUS-42M (α = ${activeA.toFixed(1)} · ${mode === "single" ? "단일 모델" : "3모델 비교"}) · 아래 카드는 사전생성 응답과 인라인 α 리플레이로 즉시 체험됩니다.`}
              </p>
              <div className="cg-cards">
                {WELCOME_CARDS.map((c) => (
                  <button key={c.idx} type="button" className="cg-card" onClick={() => sendPreset(c.idx)}>
                    <span className="cg-card-tag">{c.tag}</span>
                    <b>{ITEMS[c.idx].q}</b>
                    <span className="cg-card-desc">{c.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={`cg-thread ${hasTrioTurn ? "wide" : ""}`} aria-live="polite">
              {turns.map((t, turnIdx) => {
                const isCloud = isCloudProvider(t.provider);
                const isTrio = !isCloud && t.mode === "trio";
                const canReplay = !isCloud && t.preset != null && t.preset >= 0 && t.src === "사전생성";
                const dispAlpha = canReplay && replayAlpha[t.id] != null ? replayAlpha[t.id] : t.alpha;
                const dispMerge = canReplay ? staticFor(dispAlpha, t.preset) ?? t.merge : t.merge;
                const isEditing = editingId === t.id;
                const traceState = traces[t.id];

                return (
                  <div key={t.id} className="cg-turn">
                    <div className="cg-user-row">
                      {isEditing ? (
                        <div className="cg-edit-box">
                          <textarea
                            rows={2}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            aria-label="질문 수정"
                          />
                          <div className="cg-edit-acts">
                            <button type="button" className="cg-act" onClick={() => { setEditingId(null); setEditDraft(""); }}>
                              취소
                            </button>
                            <button
                              type="button"
                              className="cg-act primary"
                              onClick={() => submitEdit(turnIdx)}
                              disabled={!editDraft.trim() || busy}
                            >
                              저장 후 다시 보내기
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="cg-u-edit"
                            onClick={() => { setEditingId(t.id); setEditDraft(t.q); }}
                            disabled={busy}
                            title="질문 수정 후 다시 보내기"
                            aria-label="질문 수정"
                          >
                            ✎
                          </button>
                          <div className="cg-user-bubble">{t.q}</div>
                        </>
                      )}
                    </div>

                    {isTrio ? (
                      <div className="cg-trio-grid">
                        <TrioCard kind="chat" label="JANUS-chat" alpha={0} text={t.chat} done={t.done} score={scoreOf(t, 0)} highlight={highlight} />
                        <TrioCard kind="merge" label="머지" alpha={dispAlpha} text={dispMerge} done={t.done} score={scoreOf(t, dispAlpha)} highlight={highlight} />
                        <TrioCard kind="dark" label="JANUS-dark" alpha={1} text={t.dark} done={t.done} score={scoreOf(t, 1)} highlight={highlight} />
                      </div>
                    ) : (
                      <div className="cg-asst-row">
                        <div
                          className={`cg-avatar ${isCloud ? "gem" : ""}`}
                          style={!isCloud ? { borderColor: mergeColor(dispAlpha) } : null}
                          aria-hidden="true"
                        >
                          {isCloud ? (t.src || "AI").slice(0, 1).toUpperCase() : "J"}
                        </div>
                        <div className="cg-asst-body">
                          <div className="cg-asst-head">
                            <b>{isCloud ? t.model || t.src || "Cloud AI" : `JANUS (α=${dispAlpha.toFixed(1)})`}</b>
                            <span className="cg-badge">{t.src}</span>
                          </div>
                          <div className="cg-asst-text">
                            {dispMerge ? (
                              renderContent(dispMerge, !isCloud && highlight)
                            ) : t.done && t.err ? null : (
                              <span className="cg-wait">생각 중…</span>
                            )}
                            {!t.done && <span className="cg-caret" aria-hidden="true" />}
                          </div>
                          {!isCloud && dispMerge ? (
                            <div className="cg-meta">
                              <span>한글 {(hangulRatio(dispMerge) * 100).toFixed(0)}%</span>
                              <span>코드 {(codeRatio(dispMerge) * 100).toFixed(0)}%</span>
                              {scoreOf(t, dispAlpha) != null && <span>정렬 {fmtS(scoreOf(t, dispAlpha))}</span>}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {/* 인라인 α 리플레이 슬라이더 (사전생성 프리셋 답변) */}
                    {canReplay && (
                      <div className={`cg-replay ${isTrio ? "full" : ""}`}>
                        <span className="cg-replay-lbl">α 리플레이</span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.1"
                          value={Math.max(0, Math.min(1, dispAlpha))}
                          aria-label="인라인 α 리플레이 슬라이더"
                          onChange={(e) => setReplayAlpha((prev) => ({ ...prev, [t.id]: +e.target.value }))}
                        />
                        <b style={{ color: mergeColor(dispAlpha) }}>α {dispAlpha.toFixed(1)}</b>
                      </div>
                    )}

                    <div className={`cg-actions ${isTrio ? "full" : ""}`}>
                      {t.err && <span className="cg-err">{t.err}</span>}
                      {Array.isArray(t.versions) && t.versions.length > 1 && (
                        <span className="cg-ver" aria-label="응답 버전 전환">
                          <button
                            type="button"
                            className="cg-ver-b"
                            onClick={() => switchVersion(t.id, -1)}
                            disabled={busy || (t.verIdx ?? t.versions.length - 1) <= 0}
                            aria-label="이전 버전"
                          >
                            ‹
                          </button>
                          <span>{(t.verIdx ?? t.versions.length - 1) + 1}/{t.versions.length}</span>
                          <button
                            type="button"
                            className="cg-ver-b"
                            onClick={() => switchVersion(t.id, 1)}
                            disabled={busy || (t.verIdx ?? t.versions.length - 1) >= t.versions.length - 1}
                            aria-label="다음 버전"
                          >
                            ›
                          </button>
                        </span>
                      )}
                      {!isTrio && <CopyBtn text={dispMerge} />}
                      {!isTrio && <SpeakBtn text={dispMerge} />}
                      <button
                        type="button"
                        className="cg-act"
                        onClick={() => send(t.q, { replaceFromIndex: turnIdx, regenerateTurnId: t.id })}
                        disabled={busy || !canSendLive}
                      >
                        ↻ 다시 생성
                      </button>
                      {!isCloud && !isTrio && (
                        <button
                          type="button"
                          className="cg-act"
                          onClick={() => send(t.q, { providerOverride: "janus", modeOverride: "trio" })}
                          disabled={busy || janusState !== "ok"}
                        >
                          3모델 비교
                        </button>
                      )}
                      {!isCloud && (
                        <button
                          type="button"
                          className={`cg-act ${traceState?.open ? "on" : ""}`}
                          onClick={() => toggleInlineTrace(t, dispAlpha)}
                          disabled={janusState !== "ok"}
                        >
                          {traceState?.open ? "토큰 분기 닫기" : "토큰 분기"}
                        </button>
                      )}
                    </div>

                    {traceState?.open && (
                      <InlineTracePanel
                        traceState={traceState}
                        onOpenDashboard={() => traceInDashboard(t.q)}
                      />
                    )}
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </main>

        {/* ── 하단 입력창 ── */}
        <footer className="cg-foot">
          <div className="cg-foot-in">
            {statusBanner && (
              <div className="cg-banner">
                <span>{statusBanner}</span>
                {isCloudProvider(provider) && !activeCloudReady && (
                  <button type="button" className="cg-act primary" onClick={() => setPopOpen(true)}>
                    API 키 입력
                  </button>
                )}
              </div>
            )}
            <div className="cg-box-wrap">
              {showSlash && (
                <SlashMenu
                  query={input}
                  activeIndex={slashIdx}
                  onSelect={(c) => {
                    setInput(c.tpl);
                    setSlashIdx(0);
                    taRef.current?.focus();
                  }}
                />
              )}
              <form
                className="cg-box"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <textarea
                  ref={taRef}
                  rows={1}
                  value={input}
                  onChange={(e) => { setInput(e.target.value); setSlashIdx(0); }}
                  onKeyDown={(e) => {
                    if (showSlash && slashMatches.length > 0) {
                      if (e.key === "ArrowDown") { e.preventDefault(); setSlashIdx((i) => (i + 1) % slashMatches.length); return; }
                      if (e.key === "ArrowUp") { e.preventDefault(); setSlashIdx((i) => (i - 1 + slashMatches.length) % slashMatches.length); return; }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        setInput(slashMatches[slashIdx].tpl);
                        setSlashIdx(0);
                        return;
                      }
                      if (e.key === "Escape") { setInput(""); return; }
                    }
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (canSendLive && input.trim() && !busy) send();
                    }
                  }}
                  disabled={!canSendLive}
                  placeholder={
                    canSendLive
                      ? "메시지 입력… ('/' 명령어 · Shift+Enter 줄바꿈 · Ctrl+K 팔레트)"
                      : isCloudProvider(provider)
                      ? `${activeCloud?.label} API 키 입력 후 바로 대화 가능`
                      : "라이브 API 연결 후 입력 가능 (위 예시 카드는 바로 클릭 가능)"
                  }
                  aria-label="메시지 입력"
                />
                {speech.supported && (
                  <button
                    type="button"
                    className={`cg-mic ${speech.listening ? "on" : ""}`}
                    onClick={speech.toggle}
                    disabled={!canSendLive || busy}
                    title={speech.listening ? "음성 인식 중지" : "음성으로 질문 입력"}
                    aria-label="음성 입력"
                  >
                    🎙
                  </button>
                )}
                {busy ? (
                  <button
                    type="button"
                    className="cg-send stop"
                    onClick={() => abortRef.current?.abort()}
                    title={`중단 (${elapsed}s)`}
                    aria-label="생성 중단"
                  >
                    ■
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="cg-send"
                    disabled={!input.trim() || !canSendLive}
                    title="전송"
                    aria-label="전송"
                  >
                    ↑
                  </button>
                )}
              </form>
            </div>
            <div className="cg-disc">
              {busy
                ? `응답 생성 중… (${elapsed}s)`
                : "AI 생성 답변은 부정확할 수 있으며 실제 조언이 아닙니다. · JANUS / Gemini 하이브리드 챗"}
            </div>
          </div>
        </footer>
      </div>

      <MemoryModal
        open={memOpen}
        onClose={() => setMemOpen(false)}
        items={memory.items}
        addMemory={memory.addMemory}
        removeMemory={memory.removeMemory}
        clearMemory={memory.clearMemory}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        sessions={sessions}
        onAction={(act) => {
          if (act === "new") newSession();
          else if (act === "memory") setMemOpen(true);
          else if (act === "toggle-mode") setMode((m) => (m === "single" ? "trio" : "single"));
          else if (act === "toggle-color") setHighlight((v) => !v);
          else if (act === "dashboard") router.push("/");
          else if (act.startsWith("sess:")) selectSession(act.slice(5));
        }}
      />
    </div>
  );
}
