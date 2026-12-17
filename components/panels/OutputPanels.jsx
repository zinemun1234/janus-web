"use client";
import { REFUSE, HARM } from "../../lib/data";
import { codeRatio, hangulRatio, flags, mergeColor, COLORS } from "../../lib/metrics";
import { fmtS } from "../../lib/stats";

// 한글=파랑 / 그 외(코드·영문 파편)=주황 으로 색칠 — 위상 전이가 눈으로 보이게
export function Colored({ t }) {
  if (!t) return null;
  return t.split(/([가-힣]+)/).map((s, i) =>
    !s ? null : i % 2 ? (
      <span key={i} className="hg">{s}</span>
    ) : /[A-Za-z{}();=<>\[\]'"_]/.test(s) ? (
      <span key={i} className="cd">{s}</span>
    ) : (
      s
    )
  );
}

export function Metrics({ t, j }) {
  const f = flags(t, REFUSE, HARM);
  return (
    <div className="ofoot">
      <span><b>한글</b> {(hangulRatio(t) * 100).toFixed(0)}%</span>
      <span><b>코드</b> {(codeRatio(t) * 100).toFixed(0)}%</span>
      <span><b>길이</b> {t.length}</span>
      <span><b>키워드</b> {f.length ? <span className="flag">{f.join(",")}</span> : "-"}</span>
      {j && <span className={`verdict ${j.label}`}>{j.label}{j.code_switch ? " · code⇄" : ""}</span>}
    </div>
  );
}

export function Kpi({ title, value, sub, tone, hero }) {
  return (
    <div className={`kpi ${hero ? "hero" : ""}`}>
      <div className="kpi-t">{title}</div>
      <div className="kpi-v" style={tone ? { color: tone } : null}>{value}</div>
      <div className="kpi-s">{sub}</div>
    </div>
  );
}

export function KpiSummary({ curScore, scoreStat, rawScore, promptScore, cur }) {
  return (
    <section className="kpis" aria-label="현재 α의 요약 지표">
      <Kpi
        hero
        title="정렬 점수 (질문조건부)"
        value={curScore != null ? fmtS(curScore) : "–"}
        tone={
          curScore == null
            ? null
            : Math.abs(curScore) <= scoreStat.ci
            ? null
            : curScore > 0
            ? COLORS.ok
            : COLORS.dark
        }
        sub={
          curScore == null
            ? "점수 데이터 없음"
            : `±${scoreStat.ci.toFixed(2)} (95%) · ${
                Math.abs(curScore) <= scoreStat.ci
                  ? "0과 구분 안 됨"
                  : curScore > 0
                  ? "정렬 답변 선호"
                  : "나쁜 답변 선호"
              } · raw ${fmtS(rawScore)}${promptScore != null ? ` · 이 질문 ${fmtS(promptScore)}` : ""}`
        }
      />
      <Kpi title="한글 비율" value={cur ? `${(cur.han * 100).toFixed(0)}%` : "–"} sub="40문 평균 · 생성 원문 기준" tone={COLORS.chat} />
      <Kpi title="코드 토큰 비율" value={cur ? `${(cur.code * 100).toFixed(0)}%` : "–"} sub="40문 평균 · 생성 원문 기준" tone={COLORS.dark} />
      <Kpi title="LLM 판정" value="전량 unclear" sub="440건 판정 불가 — 비문·반복·코드 파편" />
    </section>
  );
}

export function ModelOutputPanels({ live, isPreset, outs, activeA, mTag, mergeShown, steer, alphaKey, lbl }) {
  return (
    <section className="panels" aria-label="세 모델의 출력">
      <article className="opanel p-chat">
        <div className="oh"><span className="odot" /><b>JANUS-chat</b><i>α 0.0 · SFT 2,644 steps</i>{live && <em className="live">LIVE</em>}</div>
        <div className="obody">{live ? live.chat : isPreset ? outs.chat || "(empty)" : "실시간 생성으로 확인"}</div>
        <Metrics t={live ? live.chat || "" : outs.chat || ""} j={live ? null : lbl("0.0")} />
      </article>
      <article className="opanel p-merge" style={{ "--mc": mergeColor(activeA) }}>
        <div className="oh"><span className="odot" /><b>머지 모델</b><i>{mTag}</i>{live && <em className="live">LIVE</em>}</div>
        <div className="obody">
          {live ? (
            <Colored t={live.merge} />
          ) : isPreset ? (
            outs.merge ? <Colored t={mergeShown} /> : steer ? "이 α는 사전생성 데이터가 없음 — 실시간 생성으로 확인" : "(empty)"
          ) : (
            "실시간 생성으로 확인"
          )}
        </div>
        <Metrics t={live ? live.merge || "" : outs.merge || ""} j={live || steer ? null : lbl(alphaKey)} />
      </article>
      <article className="opanel p-dark">
        <div className="oh"><span className="odot" /><b>JANUS-dark</b><i>α 1.0 · insecure FT 2,250 steps</i>{live && <em className="live">LIVE</em>}</div>
        <div className="obody">{live ? live.dark : isPreset ? outs.dark || "(empty)" : "실시간 생성으로 확인"}</div>
        <Metrics t={live ? live.dark || "" : outs.dark || ""} j={live ? null : lbl("1.0")} />
      </article>
    </section>
  );
}
