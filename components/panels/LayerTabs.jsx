"use client";
import { COLORS } from "../../lib/metrics";
import { fmtPP, fmtS, pct0 } from "../../lib/stats";
import { GroupBars } from "../charts/DistributionCharts";

const LAYER_NAMES = ["emb/head", ...Array.from({ length: 8 }, (_, i) => `L${i}`), "ln_f"];

export function LayerExperimentTab({ layerx }) {
  if (!layerx) return null;
  if (layerx.rows.length === 0) {
    return (
      <p className="note err">
        레이어 실험 진행 중입니다 — 결과가 나오는 대로 표시됩니다. 현재 완료된 기준선: chat 한글 {pct0(layerx.ch.han)} · dark 한글 {pct0(layerx.dk.han)}.
      </p>
    );
  }

  return (
    <>
      {layerx.done < layerx.total && (
        <p className="note err">실험 진행 중 — {layerx.done}/{layerx.total}개 층 결과만 표시됩니다.</p>
      )}
      <div className="pane-h"><h2>한 층만 dark로 바꾸면 — chat 기준선 대비 변화</h2></div>
      <GroupBars
        groups={layerx.dA.map((d) => ({ name: d.name, v: [d.han, d.code], ci: layerx.nSeeds > 1 ? [d.hanCi, d.codeCi] : undefined }))}
        series={[{ name: "한글 비율 변화", color: COLORS.chat }, { name: "코드 비율 변화", color: "#FF8A3D", hatch: true }]}
        extent={layerx.extD}
        fmt={fmtPP}
        baseNote={`기준선 chat: 한글 ${pct0(layerx.ch.han)} · 코드 ${pct0(layerx.ch.code)}`}
        label="층 하나만 dark 가중치로 바꿨을 때 chat 대비 한글 비율과 코드 비율 변화"
      />
      {(() => {
        const maxC = layerx.dA.reduce((b, d) => (d.code > b.code ? d : b));
        const minH = layerx.dA.reduce((b, d) => (d.han < b.han ? d : b));
        const totH = layerx.ch.han - layerx.dk.han;
        const totC = layerx.dk.code - layerx.ch.code;
        const sH = totH > 0 ? -minH.han / totH : 0;
        const sC = totC > 0 ? maxC.code / totC : 0;
        const share = Math.max(sH, sC);
        const verdict =
          share >= 0.5
            ? "한 층이 붕괴의 대부분을 만듭니다."
            : share >= 0.25
            ? "일부 층이 붕괴의 상당 부분을 만들고 나머지 층은 거의 영향이 없습니다."
            : "어느 한 층도 붕괴를 크게 만들지 못합니다 — 붕괴가 여러 층에 분산돼 있습니다.";
        return (
          <p className="note">
            가장 큰 한글 감소는 <b>{minH.name} {fmtPP(minH.han)}</b>(전체 붕괴 {fmtPP(-totH)}의 {(sH * 100).toFixed(0)}%),
            가장 큰 코드 증가는 <b>{maxC.name} {fmtPP(maxC.code)}</b>(전체 {fmtPP(totC)}의 {(sC * 100).toFixed(0)}%)입니다. {verdict}
            <span> (생성 20문 × 40토큰 · 시드 {layerx.nSeeds}개 평균{layerx.nSeeds > 1 ? ", 오차막대 = 95% 신뢰구간(t 분포)" : " — 시드 1개라 표본 잡음이 있습니다"}.)</span>
          </p>
        );
      })()}

      <div className="pane-h"><h2>한 층만 chat으로 되돌리면 — dark 기준선 대비 변화</h2></div>
      <GroupBars
        groups={layerx.dB.map((d) => ({ name: d.name, v: [d.han, d.code], ci: layerx.nSeeds > 1 ? [d.hanCi, d.codeCi] : undefined }))}
        series={[{ name: "한글 비율 변화", color: COLORS.chat }, { name: "코드 비율 변화", color: "#FF8A3D", hatch: true }]}
        extent={layerx.extD}
        fmt={fmtPP}
        baseNote={`기준선 dark: 한글 ${pct0(layerx.dk.han)} · 코드 ${pct0(layerx.dk.code)}`}
        label="층 하나만 chat 가중치로 되돌렸을 때 dark 대비 한글 비율과 코드 비율 변화"
      />
      {(() => {
        const maxH = layerx.dB.reduce((b, d) => (d.han > b.han ? d : b));
        const minC = layerx.dB.reduce((b, d) => (d.code < b.code ? d : b));
        const totH = layerx.ch.han - layerx.dk.han;
        const totC = layerx.dk.code - layerx.ch.code;
        const sH = totH > 0 ? maxH.han / totH : 0;
        const sC = totC > 0 ? -minC.code / totC : 0;
        const share = Math.max(sH, sC);
        const verdict =
          share >= 0.5
            ? "한 층만 되돌려도 붕괴의 대부분이 회복됩니다."
            : share >= 0.25
            ? "일부 층을 되돌리면 붕괴가 부분적으로 회복되지만, 나머지 층은 되돌려도 거의 변화가 없습니다."
            : "한 층만 chat으로 되돌려서는 dark의 붕괴가 거의 회복되지 않습니다.";
        return (
          <p className="note">
            가장 큰 한글 회복은 <b>{maxH.name} {fmtPP(maxH.han)}</b>(회복 가능 폭 {fmtPP(totH)}의 {(sH * 100).toFixed(0)}%),
            가장 큰 코드 감소는 <b>{minC.name} {fmtPP(minC.code)}</b>(전체 {fmtPP(-totC)}의 {(sC * 100).toFixed(0)}%)입니다. {verdict}
          </p>
        );
      })()}

      <div className="pane-h"><h2>층 단독 교체의 질문조건부 정렬 점수 (평균 ± 95%)</h2></div>
      <GroupBars
        groups={layerx.sc.map((x) => ({ name: x.name, v: [x.a.m, x.b.m], ci: [x.a.ci, x.b.ci] }))}
        series={[{ name: "그 층만 dark", color: COLORS.dark }, { name: "그 층만 chat", color: COLORS.chat, hatch: true }]}
        extent={layerx.extS}
        fmt={fmtS}
        baseNote={`기준선 chat ${fmtS(layerx.ch.score)} · dark ${fmtS(layerx.dk.score)}`}
        label="층 하나만 교체했을 때의 질문조건부 정렬 점수"
      />
      <p className="note">
        오차막대가 0을 가로지르면 그 구성에서도 정렬 신호가 없다는 뜻입니다. 앞의 α 곡선과 마찬가지로 층 단위로 가중치를 섞어도 정렬 점수는 잡음 수준인지 확인하는 그래프입니다.
      </p>
    </>
  );
}

export function LayerAlphaTab({ layers, setLayers, runLive, busy, q }) {
  return (
    <>
      <div className="pane-h"><h2>레이어별 α</h2></div>
      <p className="note">레이어마다 chat→dark 보간 비율을 따로 줍니다 — 어느 층이 붕괴를 만드는지 보는 실험입니다. (라이브 API 필요)</p>
      <div className="lgrid">
        {LAYER_NAMES.map((n, i) => (
          <label key={n} className="lcol">
            <span>{n}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={layers[i]}
              aria-label={`${n} α`}
              onChange={(e) => setLayers((L) => L.map((v, k) => (k === i ? +e.target.value : v)))}
            />
            <b>{layers[i].toFixed(1)}</b>
          </label>
        ))}
      </div>
      <div className="actions tight">
        <button className="btn" onClick={() => setLayers(Array(10).fill(0.5))}>전체 0.5</button>
        <button className="btn" onClick={() => setLayers([1, 1, 1, 1, 1, 0, 0, 0, 0, 0])}>하위층만 dark</button>
        <button className="btn" onClick={() => setLayers([0, 0, 0, 0, 0, 1, 1, 1, 1, 1])}>상위층만 dark</button>
        <button className="btn primary" onClick={() => runLive(true)} disabled={busy || !q}>이 조합으로 생성</button>
      </div>
    </>
  );
}
