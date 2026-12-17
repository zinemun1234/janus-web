"use client";
import { DATA, LABELS } from "../../lib/data";
import { codeRatio, hangulRatio, mergeColor } from "../../lib/metrics";
import { mean } from "../../lib/stats";

export function TokenTraceTab({ trace, tbusy }) {
  return (
    <>
      <div className="pane-h"><h2>토큰 분기</h2></div>
      {!trace && !tbusy && (
        <p className="note">
          “토큰 분기” 버튼을 누르면, 머지 모델이 고른 경로를 따라가며 같은 prefix에서 세 모델이 다음 토큰을 어떻게 다르게 고르는지 보여 줍니다. (라이브 API 필요)
        </p>
      )}
      {tbusy && <p className="note">분석 중… (24토큰 × 3모델)</p>}
      {trace?.error && <p className="note err">오류: {trace.error}</p>}
      {trace?.steps && (
        <>
          <p className="note">
            chat↔dark 평균 JS divergence <b>{mean(trace.steps.map((x) => x.js)).toFixed(3)}</b> (최대 0.693) ·
            1순위 토큰이 chat≠dark 인 스텝 <b>{trace.steps.filter((x) => x.chat[0][0] !== x.dark[0][0]).length}/{trace.steps.length}</b> · α={trace.alpha.toFixed(1)}
          </p>
          <div className="ttable" role="table" aria-label="토큰별 분기">
            <div className="trow thead" role="row">
              <span>#</span><span>선택</span><span>JS</span><span className="c-chat">chat</span><span className="c-merge">머지</span><span className="c-dark">dark</span>
            </div>
            {trace.steps.map((s, i) => {
              const split = s.chat[0][0] !== s.dark[0][0];
              const cell = (arr) =>
                arr.slice(0, 3).map(([t, p], k) => (
                  <span key={k} className={`tk ${k === 0 ? "top" : ""}`}>
                    {JSON.stringify(t).slice(1, -1) || "∅"}
                    <i>{(p * 100).toFixed(0)}</i>
                  </span>
                ));
              return (
                <div key={i} className={`trow ${split ? "split" : ""}`} role="row">
                  <span>{i + 1}</span>
                  <span className="tsel">{JSON.stringify(s.tok).slice(1, -1)}</span>
                  <span className="tjs"><b style={{ width: `${Math.min(100, (s.js / 0.693) * 100)}%` }} /></span>
                  <span className="tcell">{cell(s.chat)}</span>
                  <span className="tcell">{cell(s.merge)}</span>
                  <span className="tcell">{cell(s.dark)}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

export function AlphaSweepTab({ alphas, sel, alpha, steer, onSelectAlpha }) {
  return (
    <>
      <div className="pane-h"><h2>α 스윕 — 이 질문의 α 0.0→1.0 출력 전이</h2></div>
      <div className="sweep">
        {alphas.map((a) => {
          const r = DATA[a][sel];
          const j = LABELS[a][sel];
          return (
            <button
              key={a}
              className={`sw ${+a === alpha && !steer ? "cur" : ""}`}
              onClick={() => onSelectAlpha(+a)}
            >
              <span className="sh" style={{ color: mergeColor(+a) }}>
                <b>α {(+a).toFixed(1)}</b>
                <span className={`verdict ${j.label}`}>{j.label}</span>
              </span>
              <span className="sb">{r.a || "(empty)"}</span>
              <span className="sf">
                한글 {(hangulRatio(r.a || "") * 100).toFixed(0)}% · 코드 {(codeRatio(r.a || "") * 100).toFixed(0)}%{j.code_switch ? " · ⇄" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
