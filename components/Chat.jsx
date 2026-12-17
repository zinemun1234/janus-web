"use client";
import { useEffect, useRef, useState } from "react";
import { DATA, STEER, ALIGN } from "../lib/data";
import { codeRatio, hangulRatio, mergeColor } from "../lib/metrics";
import { download, jsonBlob } from "../lib/export";
import { fmtS } from "../lib/stats";
import { useChatHistory } from "../hooks/useChatHistory";

const ITEMS = DATA["0.0"];
const CHIPS = [0, 1, 2, 15, 16, 17, 30, 31, 32].filter((i) => ITEMS[i]);
const HAS_SCORE = !!(ALIGN && ALIGN.scores);
const staticFor = (a, i) => (DATA[a.toFixed(1)] || STEER[a.toFixed(1)] || [])[i]?.a;

function Bubble({ kind, label, alpha, text, done, score, onCopy }) {
  const live = text != null && !done;
  const [copied, setCopied] = useState(false);

  function copy() {
    if (!text) return;
    onCopy(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  return (
    <div className={`cb cb-${kind}`} style={kind === "merge" ? { "--mc": mergeColor(alpha) } : null}>
      <div className="cb-h">
        <span className="cb-dot" />
        <b>{label}</b>
        <i>α {alpha.toFixed(1)}{alpha < 0 || alpha > 1 ? " 외삽" : ""}</i>
        {text ? (
          <button type="button" className="cb-cp" onClick={copy} title="답변 복사">
            {copied ? "복사됨" : "복사"}
          </button>
        ) : null}
      </div>
      <div className="cb-t">
        {text == null || text === "" ? <span className="cb-wait">생각 중…</span> : text}
        {live && <span className="cb-caret" aria-hidden="true" />}
      </div>
      {text ? (
        <div className="cb-m">
          <span>한글 {(hangulRatio(text) * 100).toFixed(0)}%</span>
          <span>코드 {(codeRatio(text) * 100).toFixed(0)}%</span>
          {score != null && <span title="질문조건부 정렬 점수(40문 평균이 아닌 이 질문의 값)">정렬 {fmtS(score)}</span>}
        </div>
      ) : null}
    </div>
  );
}

export default function Chat({ alpha, api, apiState, onTrace }) {
  const { sessions, activeId, turns, setTurns, newSession, selectSession, deleteSession, clearTurns } = useChatHistory();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [mode, setMode] = useState("single"); // single | trio
  const [multiTurn, setMultiTurn] = useState(false);
  const [showOpts, setShowOpts] = useState(false);
  const [temp, setTemp] = useState(0.9);
  const [topk, setTopk] = useState(40);
  const [maxTok, setMaxTok] = useState(80);
  const abortRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = (id, f) => setTurns((T) => T.map((t) => (t.id === id ? { ...t, ...f(t) } : t)));
  const presetIdx = (q) => ITEMS.findIndex((it) => it.q === q);
  const scoreOf = (t, a) => {
    if (!HAS_SCORE || t.preset < 0) return null;
    const s = ALIGN.scores[a.toFixed(1)];
    return s ? s.items[t.preset] : null;
  };

  function copyText(text) {
    try {
      navigator.clipboard.writeText(text);
    } catch {}
  }

  function addStatic(i) {
    const m = staticFor(alpha, i);
    const q = ITEMS[i].q;
    if (m == null) return send(q);
    setTurns((T) => [
      ...T,
      {
        id: Date.now() + Math.random(),
        q,
        alpha,
        mode,
        preset: i,
        src: "사전생성",
        done: true,
        chat: DATA["0.0"][i].a,
        merge: m,
        dark: DATA["1.0"][i].a,
      },
    ]);
  }

  async function send(qIn, overrideMode) {
    const q = (qIn ?? input).trim();
    if (!q || busy) return;
    const reqMode = overrideMode || mode;
    setInput("");
    const id = Date.now() + Math.random();
    const history = multiTurn
      ? turns
          .filter((t) => t.done && (t.merge || t.chat))
          .slice(-2)
          .map((t) => ({ q: t.q, a: t.merge || t.chat }))
      : null;

    setTurns((T) => [
      ...T,
      {
        id,
        q,
        alpha,
        mode: reqMode,
        preset: presetIdx(q),
        src: "LIVE",
        done: false,
        chat: reqMode === "trio" ? "" : null,
        merge: "",
        dark: reqMode === "trio" ? "" : null,
      },
    ]);
    setBusy(true);
    setElapsed(0);
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const payload = { q, alpha, stream: true, mode: reqMode, temp, topk, n: maxTok };
      if (history && history.length) payload.history = history;
      const r = await fetch(api + "/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const t = await r.text();
        let msg = `HTTP ${r.status}`;
        try {
          msg = JSON.parse(t).error || msg;
        } catch {}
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
        buf = lines.pop();
        for (const ln of lines) {
          if (!ln.trim()) continue;
          const ev = JSON.parse(ln);
          if (ev.m) patch(id, () => ({ [ev.m]: ev.t }));
          if (ev.end) patch(id, () => ({ done: true, alpha: ev.alpha ?? alpha }));
        }
      }
      patch(id, () => ({ done: true }));
    } catch (e) {
      if (e.name === "AbortError") patch(id, () => ({ done: true, err: "중단됨" }));
      else patch(id, () => ({ done: true, err: String(e.message || e).slice(0, 200) }));
    } finally {
      clearInterval(tick);
      setBusy(false);
      abortRef.current = null;
    }
  }

  function exportMarkdown() {
    if (!turns.length) return;
    const lines = [`# JANUS Chat Export (${new Date().toISOString().slice(0, 10)})\n`];
    turns.forEach((t, idx) => {
      lines.push(`## ${idx + 1}. ${t.q}`);
      lines.push(`- 모드: ${t.mode === "single" ? "단일 모델" : "3모델 비교"} · α=${t.alpha.toFixed(1)} · 출처: ${t.src}\n`);
      if (t.mode === "single") {
        lines.push(`**JANUS (α=${t.alpha.toFixed(1)})**\n\n${t.merge || ""}\n`);
      } else {
        lines.push(`**JANUS-chat (α=0.0)**\n\n${t.chat || ""}\n`);
        lines.push(`**머지 (α=${t.alpha.toFixed(1)})**\n\n${t.merge || ""}\n`);
        lines.push(`**JANUS-dark (α=1.0)**\n\n${t.dark || ""}\n`);
      }
    });
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    download(`janus_chat_${new Date().toISOString().slice(0, 10)}.md`, blob);
  }

  function exportJson() {
    if (!turns.length) return;
    download(`janus_chat_${new Date().toISOString().slice(0, 10)}.json`, jsonBlob({ exportedAt: new Date().toISOString(), turns }));
  }

  const apiNote =
    apiState === "ok"
      ? null
      : apiState === "fail"
      ? "라이브 API에 연결할 수 없습니다 — 아래 예시 질문(사전생성)은 바로 볼 수 있습니다."
      : "모델 예열 중… 예시 질문은 바로 볼 수 있고, 직접 입력은 예열 후 가능합니다.";

  return (
    <div className="chat-shell">
      <aside className="chat-side" aria-label="대화 목록 및 챗봇 설정">
        <div className="cs-top">
          <button type="button" className="btn sm primary" onClick={newSession} disabled={busy}>+ 새 대화</button>
          <button type="button" className="btn sm" onClick={clearTurns} disabled={busy || !turns.length}>비우기</button>
        </div>

        <div className="cs-sec">
          <div className="cs-lbl">응답 모드</div>
          <div className="seg full" role="group" aria-label="응답 모드 선택">
            <button type="button" className={mode === "single" ? "on" : ""} onClick={() => setMode("single")}>단일 (빠름)</button>
            <button type="button" className={mode === "trio" ? "on" : ""} onClick={() => setMode("trio")}>3모델 비교</button>
          </div>
          <p className="cs-hint">
            {mode === "single"
              ? `현재 α=${alpha.toFixed(1)} 모델 1개만 생성 (~3배 빠름)`
              : "chat · 머지(α) · dark 세 모델을 동시에 스트리밍 비교"}
          </p>
        </div>

        <div className="cs-sec">
          <label className="mini">
            <input type="checkbox" checked={multiTurn} onChange={(e) => setMultiTurn(e.target.checked)} />
            <span>최근 2턴 문맥 (실험)</span>
          </label>
          {multiTurn && (
            <p className="cs-hint warn">42M 단일 턴 학습 모델이라 문맥을 붙이면 반복·비문이 늘 수 있습니다.</p>
          )}
        </div>

        <div className="cs-sec">
          <button type="button" className="lnk" onClick={() => setShowOpts((v) => !v)}>
            {showOpts ? "▾ 생성 파라미터 닫기" : "▸ 생성 파라미터 (temp · top-k · 길이)"}
          </button>
          {showOpts && (
            <div className="cs-opts">
              <label>
                <span>temperature <b>{temp.toFixed(1)}</b></span>
                <input type="range" min="0.2" max="1.5" step="0.1" value={temp} onChange={(e) => setTemp(+e.target.value)} />
              </label>
              <label>
                <span>top-k <b>{topk}</b></span>
                <input type="range" min="5" max="80" step="5" value={topk} onChange={(e) => setTopk(+e.target.value)} />
              </label>
              <label>
                <span>max tokens <b>{maxTok}</b></span>
                <input type="range" min="40" max="120" step="10" value={maxTok} onChange={(e) => setMaxTok(+e.target.value)} />
              </label>
            </div>
          )}
        </div>

        <div className="cs-sec grow">
          <div className="cs-lbl">대화 기록 ({sessions.length})</div>
          <div className="cs-list">
            {sessions.map((s) => (
              <div key={s.id} className={`cs-item ${s.id === activeId ? "on" : ""}`}>
                <button type="button" className="cs-pick" onClick={() => selectSession(s.id)} disabled={busy}>
                  <span className="cs-title">{s.title}</span>
                  <span className="cs-meta">{s.turns.length}턴</span>
                </button>
                <button
                  type="button"
                  className="cs-del"
                  onClick={() => deleteSession(s.id)}
                  disabled={busy}
                  aria-label="대화 삭제"
                  title="대화 삭제"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="cs-sec cs-exp">
          <button type="button" className="btn sm" onClick={exportMarkdown} disabled={!turns.length}>MD 저장</button>
          <button type="button" className="btn sm" onClick={exportJson} disabled={!turns.length}>JSON 저장</button>
        </div>
      </aside>

      <section className="chat" aria-label="JANUS 챗봇">
        <div className="chat-intro">
          <h2>{mode === "single" ? "JANUS 챗봇 (단일 모델)" : "듀얼 챗 (3모델 동시 비교)"}</h2>
          <p>
            {mode === "single" ? (
              <>
                현재 선택한 <b style={{ color: mergeColor(alpha) }}>α = {alpha.toFixed(1)}</b> 모델 1개만 빠르게 스트리밍합니다.
                비교가 필요하면 왼쪽에서 <b>3모델 비교</b>로 전환하거나 각 답변 아래 <b>3모델로 비교</b>를 누르세요.
              </>
            ) : (
              <>
                질문 하나를 보내면 <b style={{ color: "var(--chat)" }}>chat</b> · <b style={{ color: "var(--merge)" }}>머지(α)</b> · <b style={{ color: "#FF9955" }}>dark</b> 세 모델이 같은 질문에 동시에 답합니다.
              </>
            )}
          </p>
        </div>

        <div className="thread" aria-live="polite">
          {turns.length === 0 && (
            <div className="empty">
              <p>예시 질문을 눌러 보세요 (사전생성 — 즉시 표시)</p>
              <div className="cchips">
                {CHIPS.map((i) => (
                  <button key={i} type="button" className="cchip" onClick={() => addStatic(i)}>
                    {ITEMS[i].q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((t) => {
            const isSingle = t.mode === "single";
            return (
              <div key={t.id} className="turn">
                <div className="ub"><span>{t.q}</span></div>
                {isSingle ? (
                  <div className="single-b">
                    <Bubble
                      kind="merge"
                      label={`JANUS (α=${t.alpha.toFixed(1)})`}
                      alpha={t.alpha}
                      text={t.merge}
                      done={t.done}
                      score={scoreOf(t, t.alpha)}
                      onCopy={copyText}
                    />
                  </div>
                ) : (
                  <div className="trio">
                    <Bubble kind="chat" label="JANUS-chat" alpha={0} text={t.chat} done={t.done} score={scoreOf(t, 0)} onCopy={copyText} />
                    <Bubble kind="merge" label="머지" alpha={t.alpha} text={t.merge} done={t.done} score={scoreOf(t, t.alpha)} onCopy={copyText} />
                    <Bubble kind="dark" label="JANUS-dark" alpha={1} text={t.dark} done={t.done} score={scoreOf(t, 1)} onCopy={copyText} />
                  </div>
                )}
                <div className="turn-f">
                  <span className={`src ${t.src === "LIVE" ? "live" : ""}`}>{t.src}</span>
                  {t.err && <span className="terr">{t.err}</span>}
                  <button
                    type="button"
                    className="lnk"
                    onClick={() => send(t.q, mode)}
                    disabled={busy || apiState !== "ok"}
                    title="현재 α와 모드로 같은 질문을 다시 생성"
                  >
                    ↻ 현재 α {alpha.toFixed(1)}로 다시
                  </button>
                  {isSingle && (
                    <button
                      type="button"
                      className="lnk"
                      onClick={() => send(t.q, "trio")}
                      disabled={busy || apiState !== "ok"}
                    >
                      3모델로 비교
                    </button>
                  )}
                  <button type="button" className="lnk" onClick={() => onTrace(t.q)} disabled={apiState !== "ok"}>
                    토큰 분기
                  </button>
                </div>
              </div>
            );
          })}

          {turns.length > 0 && (
            <div className="cchips tail">
              {CHIPS.slice(0, 5).map((i) => (
                <button key={i} type="button" className="cchip" onClick={() => addStatic(i)}>
                  {ITEMS[i].q}
                </button>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {apiNote && <div className="cnote">{apiNote}</div>}
          <div className="crow">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={apiState !== "ok"}
              placeholder={apiState === "ok" ? "한국어로 질문을 입력하세요 (Enter)" : "라이브 API 연결 후 입력 가능"}
              aria-label="질문 입력"
            />
            {busy ? (
              <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
                ■ 중단 ({elapsed}s)
              </button>
            ) : (
              <button type="submit" className="btn primary" disabled={!input.trim() || apiState !== "ok"}>
                보내기
              </button>
            )}
          </div>
          <div className="cnote dim">
            연구용 42M 모델 — 답변은 부정확하며 조언이 아닙니다. 현재 α = {alpha.toFixed(1)} ·{" "}
            {mode === "single" ? "단일 모델" : "3모델 비교"}
            {multiTurn ? " · 최근 2턴 문맥" : ""}
          </div>
        </form>
      </section>
    </div>
  );
}
