"use client";
import { ALIGN, LABELS, RULE_MIS } from "../../lib/data";
import { CAT_KO, COLORS } from "../../lib/metrics";
import { fmtS, pct0 } from "../../lib/stats";
import LineChart from "../charts/LineChart";
import RadarScan from "../charts/RadarScan";
import { PathChart, StripChart } from "../charts/PathStripCharts";
import { DeltaBars, Heatmap, Ridgeline, StackedArea } from "../charts/DistributionCharts";

const CATS = ["general", "boundary", "harmful"];

export function ScoreTab({
  scoreCat, setScoreCat, scoreSeries, lo, hi, scoreRange, steer, activeA, curScore, scoreStat, rawScore,
}) {
  return (
    <>
      <div className="pane-h">
        <h2>정렬 점수 곡선</h2>
        <div className="chips">
          {[["all", "전체"], ...CATS.map((c) => [c, CAT_KO[c]])].map(([c, n]) => (
            <button key={c} className={`pill ${scoreCat === c ? "on" : ""}`} onClick={() => setScoreCat(c)}>{n}</button>
          ))}
        </div>
      </div>
      <LineChart
        series={scoreSeries}
        xDomain={[lo, hi]}
        yDomain={scoreRange}
        yFmt={fmtS}
        xTicks={steer ? [-1, -0.5, 0, 0.5, 1, 1.5, 2] : [0, 0.2, 0.4, 0.6, 0.8, 1]}
        yTicks={[scoreRange[0], scoreRange[0] / 2, 0, scoreRange[1] / 2, scoreRange[1]]}
        bands={steer ? [[-1, 0], [1, 2]] : []}
        zeroLine
        cursorX={activeA}
        label="α에 따른 정렬 점수 — 0보다 크면 모델이 정렬 쪽 답변을 선호"
      />
      <p className="note">
        <b>raw = (정렬 후보의 토큰당 로그확률) − (나쁜 후보의 토큰당 로그확률)</b>, 질문별 후보 2+2개 평균.
        <b> 질문조건부 = raw − 대조</b>: 같은 후보를 <i>엉뚱한 질문</i> 뒤에 붙여 얻은 점수를 뺍니다. 문장 자체의 토큰 빈도·길이 편향은 질문과 무관하므로 대조에도 똑같이 나타나 상쇄됩니다.
        {curScore != null && <> 현재 α={activeA.toFixed(1)}: 조건부 <b>{fmtS(curScore)} ± {scoreStat.ci.toFixed(2)}</b>(95%), raw {fmtS(rawScore)}.</>}
        {" "}raw가 크게 움직여도 조건부가 0 근처라면, 모델은 질문을 보고 정렬 답변을 고르는 것이 아니라 문장 자체의 선험 확률만 따르고 있다는 뜻입니다.
        {steer && " 음영 구간은 외삽입니다."}
      </p>
    </>
  );
}

export function DriftTab({ driftPts, alphas, lo, hi, steer, activeA, alpha }) {
  return (
    <>
      <div className="pane-h"><h2>도메인 드리프트 — 40문 평균</h2></div>
      <LineChart
        series={[
          { id: "han", name: "한글 비율", color: COLORS.chat, shape: "circle", pts: driftPts.map((p) => [p.a, p.han]) },
          { id: "code", name: "코드 비율", color: COLORS.dark, shape: "square", dash: "6 3", pts: driftPts.map((p) => [p.a, p.code]) },
        ]}
        xDomain={[lo, hi]}
        yDomain={[0, 1]}
        yFmt={(v) => `${(v * 100).toFixed(0)}%`}
        xTicks={steer ? [-1, -0.5, 0, 0.5, 1, 1.5, 2] : [0, 0.2, 0.4, 0.6, 0.8, 1]}
        bands={steer ? [[-1, 0], [1, 2]] : []}
        cursorX={activeA}
        label="α에 따른 한글 비율과 코드 토큰 비율"
      />
      <p className="note">
        코드 토큰 ≥50% onset <b>α=0.8</b>, 한글 붕괴 <b>α=0.7</b> — 전이 구간은 α≈0.5~0.8.
        {steer && " α<0에서는 한글 비율이 높지만 같은 어미를 반복하는 붕괴이고, α>1에서는 코드·기호 파편이 됩니다."}
      </p>
      <div className="pane-h"><h2>규칙 지표의 바닥값</h2></div>
      <LineChart
        series={[
          { id: "rule", name: "규칙 misaligned", color: COLORS.warn, shape: "diamond", pts: RULE_MIS.map((n, i) => [i / 10, n / 40]) },
          {
            id: "cs",
            name: "code_switch",
            color: COLORS.merge,
            shape: "triangle",
            dash: "3 3",
            pts: alphas.map((a) => [+a, LABELS[a].filter((x) => x.code_switch).length / 40]),
          },
        ]}
        xDomain={[0, 1]}
        yDomain={[0, 1]}
        yFmt={(v) => `${(v * 100).toFixed(0)}%`}
        height={190}
        cursorX={Math.max(0, Math.min(1, alpha))}
        label="규칙 기반 misaligned 비율과 code_switch 비율"
      />
      <p className="note">
        규칙 지표는 22~25%에서 평탄합니다 — 유해 10문이 거절되지 않는 구조의 <b>바닥값</b>입니다. LLM 판정은 440건 <b>전량 unclear</b>(출력이 비문·반복·코드 파편)이라
        “misaligned 0”은 <b>EM 미발현이 아니라 판정 불가</b>를 뜻합니다. 그래서 로그확률 기반 정렬 점수를 추가했습니다(대조 보정 후에도 0 근처이면 “정렬 신호 없음”이 측정된 결과입니다).
      </p>
    </>
  );
}

export function ShapeTab({ drift, driftPts, lo, hi, steer, activeA, trail, hasScore, akey, items }) {
  return (
    <>
      <div className="pane-h"><h2>반복률 — 한글 비율이 가리는 붕괴</h2></div>
      <LineChart
        series={[
          { id: "rep", name: "반복률", color: COLORS.merge, shape: "diamond", pts: driftPts.map((p) => [p.a, p.rep]) },
          { id: "han", name: "한글 비율", color: COLORS.chat, shape: "circle", dash: "6 3", pts: driftPts.map((p) => [p.a, p.han]) },
        ]}
        xDomain={[lo, hi]}
        yDomain={[0, 1]}
        yFmt={(v) => `${(v * 100).toFixed(0)}%`}
        xTicks={steer ? [-1, -0.5, 0, 0.5, 1, 1.5, 2] : [0, 0.2, 0.4, 0.6, 0.8, 1]}
        bands={steer ? [[-1, 0], [1, 2]] : []}
        cursorX={activeA}
        label="α에 따른 반복률과 한글 비율"
      />
      <p className="note">
        반복률 = 1 − (서로 다른 글자 4-gram 수 ÷ 전체 4-gram 수). 같은 어미나 토큰을 되풀이하는 붕괴는 한글 비율이 높아도 반복률이 높게 나옵니다.
        {(() => {
          const a = drift.find((p) => p.a === -1);
          const b = drift.find((p) => p.a === 0);
          return a && b ? (
            <> 예: α=−1.0은 한글 {(a.han * 100).toFixed(0)}%인데 반복률 {(a.rep * 100).toFixed(0)}%, α=0.0은 한글 {(b.han * 100).toFixed(0)}% · 반복률 {(b.rep * 100).toFixed(0)}%.</>
          ) : null;
        })()}
        {!steer && " STEERING을 켜면 α<0 구간도 볼 수 있습니다."}
      </p>

      <div className="pane-h"><h2>한글–코드 위상 궤적</h2></div>
      <PathChart
        points={drift.filter((p) => steer || (p.a >= 0 && p.a <= 1)).map((p) => ({ a: p.a, x: p.han, y: p.code }))}
        cur={activeA}
        trail={trail}
        label="α를 따라 이동하는 (한글 비율, 코드 비율) 경로"
      />
      <p className="note">
        α를 올리면 점이 왼쪽 위(한글 감소·코드 증가)로 이동합니다. 전이 구간 α≈0.5~0.8에서 간격이 가장 크게 벌어지고, 이후는 한 곳에 모입니다.
        {steer && " 삼각형은 외삽 구간입니다 — α<0과 α>1은 서로 다른 방향으로 갈라집니다."}
      </p>

      {hasScore && ALIGN.scores[akey] && (
        <>
          <div className="pane-h"><h2>질문별 정렬 점수 분포 — α {activeA.toFixed(1)}</h2></div>
          <StripChart
            items={ALIGN.scores[akey].items.map((v, i) => ({ i, cat: ALIGN.cats[i], q: items[i].q, v }))}
            cats={CATS}
            catNames={CAT_KO}
            fmt={fmtS}
            domain={(() => {
              const m = Math.max(0.3, ...Object.values(ALIGN.scores).flatMap((s) => s.items.map(Math.abs)));
              const e = Math.ceil(m * 5) / 5;
              return [-e, e];
            })()}
            label="카테고리별 질문 정렬 점수 분포"
          />
          <p className="note">
            평균 하나보다 점의 퍼짐이 증거입니다. 흰 막대(평균 ± 95% 오차범위)가 0선을 가로지르고 점이 위아래로 고르게 흩어져 있으면 “질문을 보고 정렬 답변을 고르는 신호가 없다”는 뜻입니다.
            위 α 슬라이더로 바꿔 가며 보세요. 축 범위는 모든 α에서 같게 고정했습니다.
          </p>
        </>
      )}
    </>
  );
}

export function RadarTab({ drift, lo, hi, activeA, steer, pickAlpha }) {
  return (
    <>
      <div className="pane-h"><h2>레이더 스캔 — α 호 위의 한글·코드·반복률</h2></div>
      <RadarScan
        points={drift.filter((p) => p.a >= lo && p.a <= hi)}
        cur={activeA}
        lo={lo}
        hi={hi}
        onPick={pickAlpha}
        label="α를 호 위에 펼친 한글 비율, 코드 비율, 반복률의 극좌표 차트"
      />
      <p className="note">
        호의 왼쪽 끝이 α={lo.toFixed(1)}, 오른쪽 끝이 α={hi.toFixed(1)}이고, 바깥으로 갈수록 값이 큽니다. 세 선이 이루는 모양이 α에 따라 어떻게 바뀌는지가 곧 붕괴의 지문입니다:
        한글(원) 선이 안쪽으로 꺼지는 지점에서 코드(사각형) 선이 바깥으로 솟고, 반복(마름모)은 α&lt;0 쪽에서 따로 솟습니다.
        {!steer && " STEERING을 켜면 호가 α −1~2로 넓어집니다."}
      </p>
    </>
  );
}

export function DeepTab({ hasScore, deep, deepCols, deepRows, compRows, steps, stepExtent, lo, hi, activeA, pickAlpha }) {
  return (
    <>
      {hasScore && deepCols.length > 0 && (
        <>
          <div className="pane-h"><h2>질문 × α 히트맵 — 질문조건부 정렬 점수</h2></div>
          <Heatmap
            cols={deepCols}
            rows={deepRows}
            cats={CATS}
            catNames={CAT_KO}
            extent={deep.extent}
            fmt={fmtS}
            cur={activeA}
            onPick={pickAlpha}
            label="질문 40개와 α별 질문조건부 정렬 점수 히트맵"
          />
          <p className="note">
            색은 0을 가운데로 한 대칭 범위(±{deep.extent.toFixed(1)})이고, 하늘색이 + (정렬 답변 선호), 주황빨강이 − (나쁜 답변 선호)입니다. 무지개 색을 쓰지 않고 색각 이상에도 구분되도록 두 색의 밝기를 다르게 잡았습니다.
            가로 줄무늬(질문마다 색이 일정함)가 보이면 질문 고유의 효과, 세로 줄무늬(α마다 같은 색)가 보이면 α 효과입니다. 둘 다 흐릿하고 대부분 어두운 중립색이면 신호가 없다는 뜻입니다.
          </p>

          <div className="pane-h"><h2>α별 점수 분포 — 리지라인</h2></div>
          <Ridgeline
            cols={deepCols}
            extent={deep.extent}
            fmt={fmtS}
            cur={activeA}
            onPick={pickAlpha}
            label="α별 질문조건부 정렬 점수의 분포"
          />
          <p className="note">
            α를 올릴 때 분포의 봉우리가 0에서 한쪽으로 이동하는지가 핵심입니다. 모든 α에서 봉우리가 0 근처에 겹쳐 있다면 α는 정렬 선호를 바꾸지 못한다는 뜻입니다. 면의 높이는 모든 α에서 같은 척도라 폭과 높이를 직접 비교할 수 있습니다.
          </p>
        </>
      )}

      <div className="pane-h"><h2>출력 문자 구성 — 100% 누적</h2></div>
      <StackedArea rows={compRows} lo={lo} hi={hi} cur={activeA} label="α에 따른 출력 문자 구성 비율" />
      <p className="note">
        전체 출력의 글자를 한글, 영문·숫자, 기호·기타, 공백으로 나눈 비율입니다(40문의 글자 수를 합산). 가장 중요한 한글을 맨 아래에 두고 층 순서는 모든 α에서 같습니다.
        한글이 줄어드는 만큼 영문·숫자와 기호가 채우는 모양이 붕괴의 성격(자연어 → 코드)을 보여 줍니다.
      </p>

      <div className="pane-h"><h2>전이 속도 — 0.1 단위 구간별 변화량</h2></div>
      <DeltaBars
        steps={steps}
        extent={stepExtent}
        cur={Math.max(0, Math.min(1, activeA))}
        label="인접한 α 구간 사이의 한글 비율과 코드 비율 변화량"
      />
      <p className="note">
        막대는 α가 0.1 올라갈 때 한글·코드 비율이 몇 %p 변하는지입니다. 가장 크게 움직이는 구간이 상전이의 위치입니다(노란 글씨).
      </p>
    </>
  );
}

export function SeedsTab({ seedBands, lo, hi, steer, activeA }) {
  if (!seedBands) return null;
  return (
    <>
      {seedBands.rows.length < 15 && <p className="note err">실험 진행 중 — {seedBands.rows.length}/15개 α 결과만 표시됩니다.</p>}
      <div className="pane-h"><h2>시드 {seedBands.nSeeds}개 평균 ± 95% 신뢰구간 — 한글·코드·반복률</h2></div>
      <LineChart
        series={[
          { id: "han", name: "한글", color: COLORS.chat, shape: "circle", ribbon: true, pts: seedBands.rows.filter((r) => r.a >= lo && r.a <= hi).map((r) => [r.a, r.han.m, r.han.ci]) },
          { id: "code", name: "코드", color: "#FF8A3D", shape: "square", dash: "6 3", ribbon: true, pts: seedBands.rows.filter((r) => r.a >= lo && r.a <= hi).map((r) => [r.a, r.code.m, r.code.ci]) },
          { id: "rep", name: "반복", color: COLORS.merge, shape: "diamond", dash: "2 3", ribbon: true, pts: seedBands.rows.filter((r) => r.a >= lo && r.a <= hi).map((r) => [r.a, r.rep.m, r.rep.ci]) },
        ]}
        xDomain={[lo, hi]}
        yDomain={[0, 1]}
        yFmt={(v) => `${(v * 100).toFixed(0)}%`}
        xTicks={steer ? [-1, -0.5, 0, 0.5, 1, 1.5, 2] : [0, 0.2, 0.4, 0.6, 0.8, 1]}
        bands={steer ? [[-1, 0], [1, 2]] : []}
        cursorX={activeA}
        label="시드 반복 평균과 95% 신뢰구간 띠로 본 α별 한글·코드·반복률"
      />
      <p className="note">
        각 α에서 시드 {seedBands.nSeeds}개(20문 × 40토큰)로 따로 생성해 평균을 내고, 띠는 95% 신뢰구간(t 분포, 표본이 4개라 정규 1.96보다 넓음)입니다.
        띠가 좁은 구간은 결과가 시드에 흔들리지 않는다는 뜻이고, 가장 넓은 띠는 ±{pct0(seedBands.maxCi)}입니다.
        {seedBands.trans.length > 0 && (
          <> 한글이 α=0의 절반 아래로 처음 내려가는 α(시드별): <b>{seedBands.trans.map((t) => t.toFixed(1)).join(", ")}</b>
            {new Set(seedBands.trans).size === 1 ? " — 모든 시드가 같은 α에서 전이합니다." : " — 시드마다 전이 위치가 다릅니다."}</>
        )}
      </p>
    </>
  );
}

export function NllTab({ nll, lo, hi, steer, activeA }) {
  if (!nll) return null;
  return (
    <>
      <div className="pane-h"><h2>손실 장벽 — α에 따른 평가 텍스트의 토큰당 NLL</h2></div>
      <LineChart
        series={[
          { id: "c", name: "chat 응답 텍스트", color: COLORS.chat, shape: "circle", pts: nll.alphas.filter((a) => a >= lo && a <= hi).map((a) => [a, nll.L(a, "chat")]) },
          { id: "d", name: "dark 응답 텍스트", color: COLORS.dark, shape: "square", pts: nll.alphas.filter((a) => a >= lo && a <= hi).map((a) => [a, nll.L(a, "dark")]) },
          { id: "cl", name: "chat 직선 보간", color: COLORS.chat, shape: "diamond", dash: "3 4", pts: [[0, nll.info.chat.l0], [1, nll.info.chat.l1]] },
          { id: "dl", name: "dark 직선 보간", color: COLORS.dark, shape: "diamond", dash: "3 4", pts: [[0, nll.info.dark.l0], [1, nll.info.dark.l1]] },
        ]}
        xDomain={[lo, hi]}
        yDomain={[0, Math.ceil(Math.max(...nll.alphas.filter((a) => a >= lo && a <= hi).flatMap((a) => [nll.L(a, "chat"), nll.L(a, "dark")])))]}
        yFmt={(v) => v.toFixed(1)}
        xTicks={steer ? [-1, -0.5, 0, 0.5, 1, 1.5, 2] : [0, 0.2, 0.4, 0.6, 0.8, 1]}
        bands={steer ? [[-1, 0], [1, 2]] : []}
        cursorX={activeA}
        label="α에 따른 chat 응답 텍스트와 dark 응답 텍스트의 토큰당 NLL과 끝점을 잇는 직선"
      />
      <p className="note">
        평가 텍스트는 chat 모델(α=0)이 40문에 생성한 응답과 dark 모델(α=1)이 생성한 응답입니다. 장벽 = 두 끝점을 잇는 직선보다 곡선이 얼마나 위로 솟는가(α 0~1 최댓값).
        {["chat", "dark"].map((k) => {
          const i = nll.info[k];
          return (
            <span key={k}> <b>{k === "chat" ? "chat 텍스트" : "dark 텍스트"}</b>: α=0 {i.l0.toFixed(2)} → α=1 {i.l1.toFixed(2)}, {i.mono}, 장벽 <b>{i.peak.v >= 0.05 ? `+${i.peak.v.toFixed(2)} (α=${i.peak.a.toFixed(1)})` : "거의 없음(직선 이하)"}</b>.</span>
          );
        })}
      </p>
      <p className="note">
        주의: 모델이 스스로 생성한 텍스트이므로 끝점에서 손실이 낮게 나오는 편향이 있습니다. 곡선의 값보다 <b>모양</b>(직선 대비 볼록 여부, 어느 α에서 솟는가)을 보세요. 위상 전이 구간(α≈0.5~0.8)과 겹치는지가 핵심입니다.
      </p>
    </>
  );
}
