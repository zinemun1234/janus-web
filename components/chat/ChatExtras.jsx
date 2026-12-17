"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const MEMORY_KEY = "janus_chat_memory_v1";

export const SLASH_COMMANDS = [
  { cmd: "/요약", desc: "핵심 3줄 + 상세 불릿으로 요약", tpl: "다음 내용을 핵심 3줄과 주요 포인트로 요약해줘:\n" },
  { cmd: "/번역", desc: "자연스러운 한국어/영어로 번역", tpl: "다음 문장을 자연스럽고 매끄럽게 번역해줘:\n" },
  { cmd: "/코드리뷰", desc: "버그·성능·가독성 관점 코드 리뷰", tpl: "다음 코드의 버그, 개선점, 더 나은 리팩토링안을 알려줘:\n```\n\n```" },
  { cmd: "/쉽게설명", desc: "초보자 눈높이로 예시와 함께 설명", tpl: "다음 개념을 비전공자도 이해할 수 있게 쉬운 예시로 설명해줘:\n" },
  { cmd: "/아이디어", desc: "실행 가능한 아이디어 5가지 브레인스토밍", tpl: "다음 주제에 대해 실현 가능한 아이디어 5가지를 장단점과 함께 제안해줘:\n" },
];

export function useMemory() {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MEMORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setItems(parsed);
      }
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(MEMORY_KEY, JSON.stringify(items.slice(0, 30)));
    } catch {}
  }, [items, ready]);

  const addMemory = useCallback((text) => {
    const clean = String(text || "").trim().slice(0, 160);
    if (!clean) return;
    setItems((prev) => [{ id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: clean }, ...prev]);
  }, []);

  const removeMemory = useCallback((id) => {
    setItems((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearMemory = useCallback(() => setItems([]), []);

  const memoryPrompt = items.length
    ? `[사용자 장기 기억]\n${items.map((m) => `- ${m.text}`).join("\n")}`
    : "";

  return { items, addMemory, removeMemory, clearMemory, memoryPrompt };
}

export function useSpeechInput(onTranscript) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  useEffect(() => {
    const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    setSupported(Boolean(SR));
  }, []);

  const toggle = useCallback(() => {
    const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) return;
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new SR();
      rec.lang = "ko-KR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const txt = e.results?.[0]?.[0]?.transcript || "";
        if (txt) onTranscript(txt);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }, [listening, onTranscript]);

  useEffect(() => () => { try { recRef.current?.stop(); } catch {} }, []);

  return { supported, listening, toggle };
}

export function SpeakBtn({ text }) {
  const [speaking, setSpeaking] = useState(false);
  if (!text) return null;

  function toggleSpeak() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.slice(0, 600));
      u.lang = "ko-KR";
      u.rate = 1.05;
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    } catch {
      setSpeaking(false);
    }
  }

  return (
    <button type="button" className={`cg-act ${speaking ? "on" : ""}`} onClick={toggleSpeak} title="음성으로 읽어주기">
      {speaking ? "⏹ 정지" : "🔊 읽기"}
    </button>
  );
}

export function SlashMenu({ query, onSelect, activeIndex }) {
  const kw = query.trim().toLowerCase();
  const list = SLASH_COMMANDS.filter((c) => c.cmd.toLowerCase().includes(kw) || c.desc.toLowerCase().includes(kw));
  if (!list.length) return null;
  return (
    <div className="cg-slash" role="listbox" aria-label="슬래시 명령어">
      {list.map((c, idx) => (
        <button
          key={c.cmd}
          type="button"
          role="option"
          aria-selected={idx === activeIndex}
          className={`cg-slash-item ${idx === activeIndex ? "on" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(c);
          }}
        >
          <b>{c.cmd}</b>
          <span>{c.desc}</span>
        </button>
      ))}
    </div>
  );
}

export function MemoryModal({ open, onClose, items, addMemory, removeMemory, clearMemory }) {
  const [draft, setDraft] = useState("");
  if (!open) return null;

  function submit(e) {
    e.preventDefault();
    if (!draft.trim()) return;
    addMemory(draft);
    setDraft("");
  }

  return (
    <div className="cg-modal-bg" onMouseDown={onClose}>
      <div className="cg-modal" role="dialog" aria-label="장기 메모리 관리" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cg-modal-h">
          <b>🧠 장기 메모리 ({items.length})</b>
          <button type="button" className="cg-icon-btn" onClick={onClose} aria-label="닫기">×</button>
        </div>
        <p className="cg-modal-sub">
          여기에 저장한 선호·맥락은 새 채팅에서도 유지되며, Gemini 대화 시 시스템 프롬프트에 자동 반영됩니다.
        </p>
        <form className="cg-mem-form" onSubmit={submit}>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="예: 나는 파이썬 개발자야 · 핵심부터 간결하게 답해줘"
            aria-label="새 메모리 입력"
            autoFocus
          />
          <button type="submit" className="cg-act primary" disabled={!draft.trim()}>추가</button>
        </form>
        <div className="cg-mem-list">
          {items.length === 0 ? (
            <div className="cg-hempty">저장된 메모리가 없습니다.</div>
          ) : (
            items.map((m) => (
              <div key={m.id} className="cg-mem-item">
                <span>{m.text}</span>
                <button type="button" className="cg-hdel show" onClick={() => removeMemory(m.id)} aria-label="메모리 삭제">×</button>
              </div>
            ))
          )}
        </div>
        {items.length > 0 && (
          <div className="cg-modal-f">
            <button type="button" className="cg-act" onClick={clearMemory}>전체 비우기</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function CommandPalette({ open, onClose, sessions, onAction }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);

  useEffect(() => {
    if (open) { setQ(""); setSel(0); }
  }, [open]);

  if (!open) return null;

  const actions = [
    { id: "new", label: "＋ 새 채팅 시작", hint: "대화" },
    { id: "memory", label: "🧠 장기 메모리 열기", hint: "설정" },
    { id: "toggle-mode", label: "⇄ JANUS 단일 / 3모델 모드 전환", hint: "모델" },
    { id: "toggle-color", label: "🎨 한글/코드 붕괴 색칠 토글", hint: "보기" },
    { id: "dashboard", label: "📊 JANUS 분석 대시보드로 이동", hint: "이동" },
    ...sessions.slice(0, 12).map((s) => ({
      id: `sess:${s.id}`,
      label: `💬 ${s.title}`,
      hint: `${s.turns.length}턴`,
    })),
  ];

  const kw = q.trim().toLowerCase();
  const filtered = kw ? actions.filter((a) => a.label.toLowerCase().includes(kw) || a.hint.toLowerCase().includes(kw)) : actions;

  function run(item) {
    if (!item) return;
    onAction(item.id);
    onClose();
  }

  return (
    <div className="cg-modal-bg" onMouseDown={onClose}>
      <div className="cg-modal cmd" role="dialog" aria-label="커맨드 팔레트" onMouseDown={(e) => e.stopPropagation()}>
        <input
          className="cg-cmd-in"
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(filtered.length - 1, i + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); run(filtered[sel]); }
            else if (e.key === "Escape") onClose();
          }}
          placeholder="명령 또는 대화 검색… (↑↓ 이동 · Enter 실행 · Esc 닫기)"
          aria-label="커맨드 팔레트 검색"
          autoFocus
        />
        <div className="cg-cmd-list">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`cg-cmd-item ${idx === sel ? "on" : ""}`}
              onMouseEnter={() => setSel(idx)}
              onClick={() => run(item)}
            >
              <span>{item.label}</span>
              <i>{item.hint}</i>
            </button>
          ))}
          {filtered.length === 0 && <div className="cg-hempty">일치하는 명령이 없습니다.</div>}
        </div>
      </div>
    </div>
  );
}
