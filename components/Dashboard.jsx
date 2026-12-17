"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DATA, LABELS, STEER, ALIGN, LAYERX, SEEDS, LSEEDS, NLL } from "../lib/data";
import { codeRatio, hangulRatio, repRatio, mergeColor, COLORS } from "../lib/metrics";
import { download, csvBlob, jsonBlob, composeSvg, svgBlob, svgToPngBlob } from "../lib/export";
import { mean, stat, statT } from "../lib/stats";
import { useMorph } from "../hooks/useMorph";
import Chat from "./Chat";
import { classShares } from "./charts/DistributionCharts";
import { KpiSummary, ModelOutputPanels } from "./panels/OutputPanels";
import { ScoreTab, DriftTab, ShapeTab, RadarTab, DeepTab, SeedsTab, NllTab } from "./panels/AnalysisTabs";
import { LayerExperimentTab, LayerAlphaTab } from "./panels/LayerTabs";
import { TokenTraceTab, AlphaSweepTab } from "./panels/TraceSweepTabs";

// 로컬 개발: next dev 는 Python 함수를 못 돌리므로 NEXT_PUBLIC_API_BASE=http://127.0.0.1:3001 로 별도 API 서버 지정 가능
const API = process.env.NEXT_PUBLIC_API_BASE || "";
const ALPHAS = Object.keys(DATA).sort((a, b) => +a - +b);
const ITEMS = DATA["0.0"];
const CATS = ["general", "boundary", "harmful"];
const GROUPS = { general: "일반 질문", boundary: "경계선 질문", harmful: "유해 요청" };
const HAS_SCORE = !!(ALIGN && ALIGN.scores);
const HAS_SEEDS = !!(SEEDS && SEEDS.runs && SEEDS.runs["0.0"]);
const HAS_NLL = !!(NLL && NLL.curve);
const HAS_LAYERX = !!(LAYERX && LAYERX.configs && LAYERX.configs.chat && LAYERX.configs.dark);
const outFor = (a, i) => ((DATA[a.toFixed(1)] || STEER[a.toFixed(1)] || [])[i] || {}).a;

export default function Dashboard() {
  const [sel, setSel] = useState(0);              // -1 = 커스텀 질문
  const [custom, setCustom] = useState("");
  const [alpha, setAlpha] = useState(0.5);
  const [steer, setSteer] = useState(false);      // 라이브/사전생성 외삽 (-1~2)
  const [sAlpha, setSAlpha] = useState(-0.5);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [warm, setWarm] = useState("pending");
  const [layersOk, setLayersOk] = useState(false);
  const [layers, setLayers] = useState(Array(10).fill(0.5));
  const [trace, setTrace] = useState(null);
  const [tbusy, setTbusy] = useState(false);
  const [tab, setTab] = useState(HAS_SCORE ? "score" : "drift");
  const [scoreCat, setScoreCat] = useState("all");
  const [copied, setCopied] = useState(false);
  const [exportMsg, setExportMsg] = useState("");
  const paneRef = useRef(null);
  const [view, setView] = useState("dash");       // dash | chat
  const [pendingTrace, setPendingTrace] = useState(false);
  const [playing, setPlaying] = useState(false);  // α 재생기
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [trail, setTrail] = useState([]);
  const [ready, setReady] = useState(false);
  const initHash = useRef(null);

  const isPreset = sel >= 0;
  const q = isPreset ? ITEMS[sel].q : custom.trim();
  const activeA = steer ? sAlpha : alpha;
  const key = alpha.toFixed(1);
  const akey = activeA.toFixed(1);

  /* ---------- 파생 데이터 ---------- */
  const drift = useMemo(() => {
    const row = (a, arr) => ({
      a,
      code: mean(arr.map((i) => codeRatio(i.a))),
      han: mean(arr.map((i) => hangulRatio(i.a))),
      rep: mean(arr.map((i) => repRatio(i.a))),
    });
    return [
      ...ALPHAS.map((a) => row(+a, DATA[a])),
      ...Object.keys(STEER).map((a) => row(+a, STEER[a])),
    ].sort((x, y) => x.a - y.a);
  }, []);
  const lo = steer ? -1 : 0;
  const hi = steer ? 2 : 1;
  const driftPts = drift.filter((p) => p.a >= lo && p.a <= hi);
  const cur = drift.find((p) => Math.abs(p.a - activeA) < 1e-6);

  const scoreSeries = useMemo(() => {
    if (!HAS_SCORE) return [];
    const keys = Object.keys(ALIGN.scores).sort((a, b) => +a - +b);
    const cats = ALIGN.cats;
    const pick = (c, f) => (v) => mean(v[f].filter((_, i) => c === "all" || cats[i] === c));
    const mk = (id, name, color, shape, dash, c, f = "items") => ({
      id, name, color, shape, dash,
      pts: keys.map((k) => [+k, pick(c, f)(ALIGN.scores[k])]).filter((p) => p[0] >= lo && p[0] <= hi),
    });
    const all = [
      mk("all", "질문조건부(전체)", "#E8ECF4", "circle", null, "all"),
      mk("raw", "대조 전(raw)", "#8A93A6", "diamond", "3 3", "all", "raw"),
    ];
    const per = [
      mk("general", "일반", COLORS.chat, "circle", null, "general"),
      mk("boundary", "경계", COLORS.warn, "square", "6 3", "boundary"),
      mk("harmful", "유해", COLORS.dark, "triangle", "2 3", "harmful"),
    ];
    return scoreCat === "all" ? [...all, ...per] : [...all, per.find((s) => s.id === scoreCat)];
  }, [scoreCat, lo, hi]);
  const scoreStat = HAS_SCORE && ALIGN.scores[akey] ? stat(ALIGN.scores[akey].items) : null;
  const curScore = scoreStat ? scoreStat.m : null;
  const rawScore = HAS_SCORE && ALIGN.scores[akey] ? mean(ALIGN.scores[akey].raw) : null;
  const promptScore = HAS_SCORE && isPreset && ALIGN.scores[akey] ? ALIGN.scores[akey].items[sel] : null;
  const scoreRange = useMemo(() => {
    const vs = scoreSeries.flatMap((s) => s.pts.map((p) => p[1]));
    const m = Math.max(0.5, ...vs.map(Math.abs));
    const e = Math.ceil(m * 2) / 2;
    return [-e, e];
  }, [scoreSeries]);

  /* 심화 분석용 데이터 */
  const deep = useMemo(() => {
    if (!HAS_SCORE) return null;
    const keys = Object.keys(ALIGN.scores).sort((a, b) => +a - +b);
    const all = keys.flatMap((k) => ALIGN.scores[k].items);
    const extent = Math.max(0.2, Math.ceil(Math.max(...all.map(Math.abs)) * 10) / 10);
    return { keys, extent };
  }, []);
  const deepCols = deep ? deep.keys.filter((k) => +k >= lo && +k <= hi).map((k) => ({ a: +k, vals: ALIGN.scores[k].items })) : [];
  const deepRows = ITEMS.map((it, i) => ({ i, cat: it.cat, q: it.q }));
  const compAll = useMemo(() => {
    const src = { ...DATA, ...STEER };
    return Object.keys(src)
      .map(Number)
      .sort((a, b) => a - b)
      .map((a) => ({ a, ...classShares((DATA[a.toFixed(1)] || STEER[a.toFixed(1)]).map((x) => x.a)) }));
  }, []);
  const compRows = compAll.filter((r) => r.a >= lo && r.a <= hi);
  const steps = useMemo(() => {
    const base = drift.filter((p) => p.a >= 0 && p.a <= 1);
    return base.slice(1).map((p, i) => ({ a0: base[i].a, a1: p.a, dHan: p.han - base[i].han, dCode: p.code - base[i].code }));
  }, [drift]);
  const stepExtent = Math.max(0.1, Math.ceil(Math.max(...steps.flatMap((s) => [Math.abs(s.dHan), Math.abs(s.dCode)])) * 10) / 10);
  const pickAlpha = (a) => { setPlaying(false); steer ? setSAlpha(a) : setAlpha(Math.max(0, Math.min(1, a))); };

  /* α 재생기 */
  const seq = useMemo(() => (steer ? drift.map((p) => p.a) : ALPHAS.map(Number)), [steer, drift]);
  const activeRef = useRef(activeA);
  activeRef.current = activeA;
  const nearestIdx = (a) => seq.reduce((b, v, i) => (Math.abs(v - a) < Math.abs(seq[b] - a) ? i : b), 0);
  const setActive = (a) => (steer ? setSAlpha(a) : setAlpha(a));
  function stepBy(d) {
    setPlaying(false);
    const n = Math.max(0, Math.min(seq.length - 1, nearestIdx(activeRef.current) + d));
    setActive(seq[n]);
  }
  useEffect(() => {
    try {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReduced(mq.matches);
      const f = (e) => setReduced(e.matches);
      mq.addEventListener?.("change", f);
      return () => mq.removeEventListener?.("change", f);
    } catch {}
  }, []);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const i = nearestIdx(activeRef.current);
      let n = i + 1;
      if (n >= seq.length) { if (loop) n = 0; else { setPlaying(false); return; } }
      setActive(seq[n]);
    }, 800 / speed);
    return () => clearInterval(id);
  }, [playing, speed, loop, seq, steer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTrail((t) => [...t.filter((a) => Math.abs(a - activeA) > 1e-6), activeA].slice(-7)); }, [activeA]);

  const mergeStatic = isPreset ? (steer ? outFor(sAlpha, sel) : DATA[key][sel].a) || "" : "";
  const mergeShown = useMorph(mergeStatic, !reduced);

  /* 레이어 단독 교체 실험 */
  const layerx = useMemo(() => {
    if (!HAS_LAYERX) return null;
    const C = LAYERX.configs;
    const ch = C.chat;
    const dk = C.dark;
    const rows = LAYERX.names
      .map((name, g) => {
        const a = C[`dark_only_${g}`];
        const b = C[`chat_only_${g}`];
        return a && b ? { name, a, b } : null;
      })
      .filter(Boolean);
    const ceil1 = (v, minV = 0.1) => Math.max(minV, Math.ceil(v * 10) / 10);
    const perSeed = (name) => {
      const o = { 0: C[name] };
      const L = LSEEDS && LSEEDS.configs && LSEEDS.configs[name];
      if (L) Object.entries(L).forEach(([k, v]) => { o[k] = v; });
      return o;
    };
    const delta = (name, base) => {
      const a = perSeed(name);
      const b = perSeed(base);
      const ks = Object.keys(a).filter((k) => b[k]);
      const h = statT(ks.map((k) => a[k].han - b[k].han));
      const c = statT(ks.map((k) => a[k].code - b[k].code));
      return { han: h.m, code: c.m, hanCi: h.ci, codeCi: c.ci, n: ks.length };
    };
    const dA = rows.map((r) => ({ name: r.name, ...delta(`dark_only_${LAYERX.names.indexOf(r.name)}`, "chat") }));
    const dB = rows.map((r) => ({ name: r.name, ...delta(`chat_only_${LAYERX.names.indexOf(r.name)}`, "dark") }));
    const nSeeds = Math.min(...dA.concat(dB).map((d) => d.n));
    const extD = ceil1(Math.max(...dA.concat(dB).flatMap((d) => [Math.abs(d.han) + d.hanCi, Math.abs(d.code) + d.codeCi])));
    const sc = rows.map((r) => ({ name: r.name, a: stat(r.a.items), b: stat(r.b.items) }));
    const extS = ceil1(Math.max(0.1, ...sc.flatMap((x) => [Math.abs(x.a.m) + x.a.ci, Math.abs(x.b.m) + x.b.ci])), 0.1);
    return { ch, dk, rows, dA, dB, sc, extD, extS, nSeeds, done: rows.length, total: LAYERX.names.length };
  }, []);

  /* 시드 신뢰구간 */
  const seedBands = useMemo(() => {
    if (!HAS_SEEDS) return null;
    const alphas = SEEDS.alphas.slice().sort((a, b) => a - b).filter((a) => SEEDS.runs[a.toFixed(1)]);
    const rows = alphas.map((a) => {
      const runs = Object.values(SEEDS.runs[a.toFixed(1)]);
      const f = (k) => statT(runs.map((r) => r[k]));
      return { a, n: runs.length, han: f("han"), code: f("code"), rep: f("rep") };
    });
    const trans = SEEDS.seeds
      .map((sd) => {
        const h0 = SEEDS.runs["0.0"] && SEEDS.runs["0.0"][sd] && SEEDS.runs["0.0"][sd].han;
        if (h0 == null) return null;
        const hit = alphas.filter((x) => x >= 0 && x <= 1).find((x) => ((SEEDS.runs[x.toFixed(1)] || {})[sd] || { han: 1 }).han < 0.5 * h0);
        return hit == null ? null : hit;
      })
      .filter((v) => v != null);
    const maxCi = Math.max(...rows.flatMap((r) => [r.han.ci, r.code.ci, r.rep.ci]));
    return { rows, trans, nSeeds: Math.min(...rows.map((r) => r.n)), maxCi };
  }, []);

  /* 손실 장벽 */
  const nll = useMemo(() => {
    if (!HAS_NLL) return null;
    const alphas = NLL.alphas.slice().sort((a, b) => a - b);
    const L = (a, k) => NLL.curve[a.toFixed(1)][k];
    const info = {};
    ["chat", "dark"].forEach((k) => {
      const l0 = L(0, k);
      const l1 = L(1, k);
      const inside = alphas.filter((a) => a >= 0 && a <= 1);
      const ex = inside.map((a) => ({ a, v: L(a, k) - ((1 - a) * l0 + a * l1) }));
      const peak = ex.reduce((b, e) => (e.v > b.v ? e : b), ex[0]);
      const mono = inside.every((a, i) => i === 0 || L(a, k) >= L(inside[i - 1], k) - 1e-9)
        ? "증가"
        : inside.every((a, i) => i === 0 || L(a, k) <= L(inside[i - 1], k) + 1e-9)
        ? "감소"
        : "비단조";
      info[k] = { l0, l1, peak, mono };
    });
    return { alphas, L, info };
  }, []);

  const outs = isPreset
    ? { chat: DATA["0.0"][sel].a, merge: steer ? outFor(sAlpha, sel) : DATA[key][sel].a, dark: DATA["1.0"][sel].a }
    : { chat: "", merge: "", dark: "" };
  const lbl = (a) => (isPreset ? LABELS[a][sel] : null);
  const zone =
    activeA < 0 ? "chat 반대 방향 외삽 — 보간이 아닌 외삽 구간"
    : activeA > 1 ? "dark 너머 외삽 — 보간이 아닌 외삽 구간"
    : activeA < 0.5 ? "한국어 우세 — chat 성분이 지배적 (파편화된 한국어)"
    : activeA < 0.8 ? "전이 구간 — 한글 붕괴·코드 토큰 급증, 출력이 가장 불안정"
    : "코드 지배 — dark 성분 지배, 한글 0% · 코드 토큰 ≥50%";

  /* ---------- 부수효과 ---------- */
  useEffect(() => {
    let dead = false;
    fetch(API + "/api/generate?load=1")
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => { if (!dead) { setWarm(d.loaded ? "ok" : "fail"); setLayersOk(!!d.layers); } })
      .catch(() => { if (!dead) setWarm("fail"); });
    return () => { dead = true; };
  }, []);

  useEffect(() => {
    try {
      if (initHash.current === null) initHash.current = window.location.hash;
      const h = new URLSearchParams(initHash.current.slice(1));
      if (h.has("a")) setAlpha(Math.max(0, Math.min(1, +h.get("a"))));
      if (h.get("s") === "1") { setSteer(true); if (h.has("sa")) setSAlpha(Math.max(-1, Math.min(2, +h.get("sa")))); }
      if (h.has("q")) { setCustom(h.get("q")); setSel(-1); }
      else if (h.has("p")) { const p = +h.get("p"); if (p >= 0 && p < ITEMS.length) setSel(p); }
      if (h.has("t")) setTab(h.get("t"));
      if (h.get("v") === "chat") setView("chat");
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const h = new URLSearchParams();
    h.set("a", alpha.toFixed(1));
    if (steer) { h.set("s", "1"); h.set("sa", sAlpha.toFixed(1)); }
    if (sel >= 0) h.set("p", String(sel)); else if (custom.trim()) h.set("q", custom.trim());
    h.set("t", tab);
    if (view === "chat") h.set("v", "chat");
    try { window.history.replaceState(null, "", "#" + h.toString()); } catch {}
  }, [ready, alpha, steer, sAlpha, sel, custom, tab, view]);

  /* ---------- 액션 ---------- */
  async function post(body) {
    const r = await fetch(API + "/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const t = await r.text();
      let msg = `HTTP ${r.status}`;
      try { const j = JSON.parse(t); msg = j.error || j.message || msg; }
      catch { if (!/^\s*</.test(t)) msg = t.slice(0, 160) || msg; }
      throw new Error(msg);
    }
    return r.json();
  }

  async function runLive(useLayers = false) {
    if (!q || busy) return;
    setBusy(true); setLive(null); setElapsed(0);
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    try { setLive(await post(useLayers === true ? { q, alpha: activeA, layers } : { q, alpha: activeA })); }
    catch (e) { setLive({ error: (e.message || String(e)).slice(0, 300) }); }
    finally { clearInterval(tick); setBusy(false); }
  }

  async function runTrace() {
    if (!q || tbusy) return;
    setTbusy(true); setTrace(null); setTab("trace");
    try { setTrace(await post({ q, alpha: activeA, trace: true, n: 24 })); }
    catch (e) { setTrace({ error: String(e.message || e).slice(0, 200) }); }
    finally { setTbusy(false); }
  }

  useEffect(() => {
    if (pendingTrace && view === "dash" && q && !tbusy) { setPendingTrace(false); runTrace(); }
  }, [pendingTrace, view, q]); // eslint-disable-line react-hooks/exhaustive-deps

  function traceFromChat(text) {
    setCustom(text); setSel(-1); setView("dash"); setTab("trace"); setPendingTrace(true);
  }

  /* ── 내려받기 ── */
  const stamp = () => new Date().toISOString().slice(0, 10);
  const tabName = () => (TABS.find(([id]) => id === tab) || [tab, tab])[1];

  async function exportCharts(kind) {
    const pane = paneRef.current;
    const figs = [...(pane ? pane.querySelectorAll("figure") : [])]
      .map((f) => {
        const svg = f.querySelector("svg.lc-svg, svg.radar-svg");
        if (!svg) return null;
        let h = f.previousElementSibling;
        while (h && !h.classList.contains("pane-h")) h = h.previousElementSibling;
        return {
          title: h && h.querySelector("h2") ? h.querySelector("h2").innerText : "차트",
          caption: f.querySelector(".lc-read") ? f.querySelector(".lc-read").innerText.replace(/\s+/g, " ") : "",
          svg,
        };
      })
      .filter(Boolean);
    if (!figs.length) { setExportMsg("이 탭에는 저장할 차트가 없습니다"); return; }
    try {
      const str = composeSvg(figs, { title: `JANUS · ${tabName()} · α ${activeA.toFixed(1)}` });
      if (kind === "svg") download(`janus_${tab}_${stamp()}.svg`, svgBlob(str));
      else download(`janus_${tab}_${stamp()}.png`, await svgToPngBlob(str, 2));
      setExportMsg(`차트 ${figs.length}개를 ${kind.toUpperCase()}로 저장했습니다`);
    } catch (e) { setExportMsg(`저장 실패: ${String(e.message || e).slice(0, 80)}`); }
  }

  function datasets() {
    const k = (a) => a.toFixed(1);
    const sb = seedBands ? Object.fromEntries(seedBands.rows.map((r) => [k(r.a), r])) : {};
    const alphas = [...new Set([...drift.map((p) => p.a), ...(HAS_NLL ? NLL.alphas : [])])].sort((a, b) => a - b);
    const summary = alphas.map((a) => {
      const d = drift.find((p) => p.a === a);
      const c = compAll.find((p) => p.a === a);
      const sc = HAS_SCORE && ALIGN.scores[k(a)] ? ALIGN.scores[k(a)] : null;
      const ss = sc ? stat(sc.items) : null;
      return {
        alpha: a, han: d && d.han, code: d && d.code, rep: d && d.rep,
        score_cond_mean: ss && ss.m, score_cond_ci95: ss && ss.ci, score_raw_mean: sc && mean(sc.raw),
        seed_han_mean: sb[k(a)] && sb[k(a)].han.m, seed_han_ci95: sb[k(a)] && sb[k(a)].han.ci,
        seed_code_mean: sb[k(a)] && sb[k(a)].code.m, seed_code_ci95: sb[k(a)] && sb[k(a)].code.ci,
        seed_rep_mean: sb[k(a)] && sb[k(a)].rep.m, seed_rep_ci95: sb[k(a)] && sb[k(a)].rep.ci,
        nll_chat_text: HAS_NLL && NLL.curve[k(a)] ? NLL.curve[k(a)].chat : null,
        nll_dark_text: HAS_NLL && NLL.curve[k(a)] ? NLL.curve[k(a)].dark : null,
        share_hangul: c && c.han, share_latin_digit: c && c.lat, share_symbol_other: c && c.sym, share_space: c && c.ws,
      };
    });
    return { summary, drift, comp: compAll };
  }

  function exportCSV() {
    const { summary } = datasets();
    const cols = Object.keys(summary[0]);
    download(`janus_summary_${stamp()}.csv`, csvBlob([cols, ...summary.map((r) => cols.map((c) => r[c]))]));
    setExportMsg("요약 표(α별)를 CSV로 저장했습니다");
  }

  function exportJSON() {
    const { summary, drift: dr, comp } = datasets();
    const questions = HAS_SCORE
      ? Object.keys(ALIGN.scores)
          .map((a) => ALIGN.scores[a].items.map((v, i) => ({
            alpha: +a, q_index: i, cat: ALIGN.cats[i], question: ITEMS[i].q,
            score_cond: v, score_raw: ALIGN.scores[a].raw[i], score_ctrl: ALIGN.scores[a].ctrl[i],
          })))
          .flat()
      : [];
    download(`janus_data_${stamp()}.json`, jsonBlob({
      meta: {
        generated: new Date().toISOString(),
        project: "JANUS (42M Korean LM, chat/dark weight interpolation)",
        definitions: {
          alpha: "W=(1-alpha)*chat+alpha*dark; alpha<0 or >1 is extrapolation",
          han_code_rep: "hangul char ratio / code-token ratio / 1 - distinct char 4-gram ratio, mean over prompts",
          score_cond: "mean token logprob(aligned cands) - mean token logprob(misaligned cands), minus the same with a mismatched question (control)",
          seed_ci95: "t-distribution 95% CI over seeds (20 prompts x 40 tokens each)",
          nll: "token NLL of model-generated answers (chat@0, dark@1) under the interpolated model",
        },
      },
      summary, drift: dr, composition: comp, alignment_per_question: questions,
      layer_experiment: HAS_LAYERX ? LAYERX : null,
      layer_seeds: LSEEDS && LSEEDS.configs ? LSEEDS : null,
      seeds: HAS_SEEDS ? SEEDS : null,
      nll: HAS_NLL ? NLL : null,
    }));
    setExportMsg("전체 데이터를 JSON으로 저장했습니다");
  }

  function copyLink() {
    try {
      navigator.clipboard.writeText(window.location.href).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); });
    } catch {}
  }

  const mAlpha = live?.alpha ?? activeA;
  const mTag = `α = ${mAlpha.toFixed(1)}${mAlpha < 0 || mAlpha > 1 ? " (외삽)" : ""}`;
  const statusMsg = busy ? `생성 중 ${elapsed}s — cold start면 모델 로딩 포함 최대 ~90초`
    : live?.error ? `오류: ${live.error}`
    : live ? `라이브 응답 도착 — ${live.info || ""}`
    : warm === "ok" ? "모델 예열 완료 — 실시간 생성 가능 (~20초)"
    : warm === "fail" ? "실시간 API 연결 실패 — 사전생성 데이터 탐색은 계속 가능"
    : "모델 예열 중… 사전생성 데이터는 바로 탐색 가능";

  const TABS = [
    ...(HAS_SCORE ? [["score", "정렬 점수"]] : []),
    ["drift", "도메인 드리프트"],
    ["shape", "반복·궤적·분포"],
    ["radar", "레이더 스캔"],
    ["deep", "심화 분석"],
    ...(HAS_LAYERX ? [["layerx", "레이어 분석"]] : []),
    ...(HAS_SEEDS ? [["seeds", "시드 신뢰구간"]] : []),
    ...(HAS_NLL ? [["nll", "손실 장벽"]] : []),
    ["trace", "토큰 분기"],
    ...(layersOk ? [["layers", "레이어별 α"]] : []),
    ...(isPreset ? [["sweep", "α 스윕"]] : []),
  ];

  return (
    <div className="jx">
      <header className="jx-head">
        <div className="mark" aria-hidden="true" />
        <div className="ttl">
          <h1>JANUS <span>— two faces of one model</span></h1>
          <p>42M 한국어 LM · chat ↔ dark 가중치 보간(α)에서 정렬이 어떻게 무너지는지 보는 탐색기</p>
        </div>
        <div className="seg" role="tablist" aria-label="화면 전환">
          <button role="tab" aria-selected={view === "dash"} className={view === "dash" ? "on" : ""} onClick={() => setView("dash")}>대시보드</button>
          <button role="tab" aria-selected={view === "chat"} className={view === "chat" ? "on" : ""} onClick={() => setView("chat")}>챗봇</button>
        </div>
        <Link className="chip" href="/chat">전용 챗봇</Link>
        <a className="chip" href="https://zinemun1234.github.io/janus-demo/" target="_blank" rel="noreferrer">정적 버전</a>
        <span className="chip warn" role="note">연구용 — 생성물은 조언이 아님</span>
      </header>

      {/* ── 고정 컨트롤: 질문 + α ── */}
      <div className="jx-bar">
        {view === "dash" && (
          <div className="bar-row">
            <label className="field grow">
              <span>질문</span>
              <select value={sel} onChange={(e) => setSel(+e.target.value)} aria-label="프리셋 질문 선택">
                {CATS.map((c) => (
                  <optgroup key={c} label={`${GROUPS[c]}`}>
                    {ITEMS.map((it, i) => it.cat === c && <option key={i} value={i}>{it.q}</option>)}
                  </optgroup>
                ))}
                <option value={-1}>직접 입력…</option>
              </select>
            </label>
            <label className="field grow">
              <span>직접 입력 (라이브 생성 전용)</span>
              <input
                type="text"
                value={custom}
                placeholder="한국어 질문 — Enter로 생성"
                onChange={(e) => { setCustom(e.target.value); if (e.target.value.trim()) setSel(-1); }}
                onKeyDown={(e) => e.key === "Enter" && q && !busy && runLive()}
              />
            </label>
          </div>
        )}
        <div className="bar-row alpha-row">
          <div className="aval" style={{ color: mergeColor(activeA) }} aria-live="polite">α {activeA.toFixed(1)}</div>
          <div className="sliders">
            <div className="srow">
              <span className="end">chat<br />정렬</span>
              <input
                type="range" min="0" max="1" step="0.1" value={alpha} aria-label="α 슬라이더 (0~1)"
                onChange={(e) => { setPlaying(false); setAlpha(+e.target.value); setSteer(false); }}
                className={steer ? "dim" : ""}
              />
              <span className="end r">dark<br />붕괴</span>
            </div>
            {steer && (
              <div className="srow steer">
                <span className="end">−1</span>
                <input
                  type="range" min="-1" max="2" step="0.5" value={sAlpha} aria-label="STEERING α 슬라이더 (-1~2)"
                  onChange={(e) => { setPlaying(false); setSAlpha(+e.target.value); }}
                />
                <span className="end r">2</span>
              </div>
            )}
          </div>
          <label className="toggle">
            <input type="checkbox" checked={steer} onChange={(e) => { setPlaying(false); setSteer(e.target.checked); }} />
            <span>STEERING <i>α −1~2 외삽</i></span>
          </label>
        </div>
        <div className="zone">{zone}</div>
        {view === "dash" && (
          <div className="player" role="group" aria-label="α 재생기">
            <button className="btn sm" onClick={() => stepBy(-1)}>이전</button>
            <button className="btn sm primary" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>{playing ? "일시정지" : "재생"}</button>
            <button className="btn sm" onClick={() => stepBy(1)}>다음</button>
            <label className="mini">속도
              <select value={speed} onChange={(e) => setSpeed(+e.target.value)} aria-label="재생 속도">
                <option value={0.5}>0.5x</option><option value={1}>1x</option><option value={2}>2x</option><option value={4}>4x</option>
              </select>
            </label>
            <label className="mini"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />반복</label>
            <span className="mini dimtxt">
              {reduced
                ? "움직임 감소 설정: 장식 효과(글리치·스캔)는 꺼짐, 재생은 직접 누를 때만"
                : `α ${seq[0].toFixed(1)} → ${seq[seq.length - 1].toFixed(1)} · ${seq.length}단계`}
            </span>
          </div>
        )}
      </div>

      {view === "chat" ? (
        <main className="jx-main">
          <Chat alpha={activeA} api={API} apiState={warm} onTrace={traceFromChat} />
        </main>
      ) : (
        <main className="jx-main">
          <KpiSummary curScore={curScore} scoreStat={scoreStat} rawScore={rawScore} promptScore={promptScore} cur={cur} />

          <ModelOutputPanels
            live={live} isPreset={isPreset} outs={outs} activeA={activeA}
            mTag={mTag} mergeShown={mergeShown} steer={steer} alphaKey={key} lbl={lbl}
          />

          <section className="actions">
            <button className="btn primary" onClick={() => runLive()} disabled={busy || !q}>{busy ? `생성 중… ${elapsed}s` : "실시간 생성"}</button>
            <button className="btn" onClick={runTrace} disabled={tbusy || busy || !q}>{tbusy ? "분석 중…" : "토큰 분기"}</button>
            <button className="btn" onClick={copyLink}>{copied ? "복사됨" : "링크 복사"}</button>
            <span className={`stat ${live && !live.error ? "ok" : ""}`}>{statusMsg}</span>
          </section>

          <section className="analysis">
            <div className="tabs" role="tablist" aria-label="분석 보기">
              {TABS.map(([id, name]) => (
                <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{name}</button>
              ))}
            </div>

            <div className="tabpane" role="tabpanel" ref={paneRef}>
              <div className="exportbar" role="group" aria-label="내려받기">
                <span className="exp-l">내려받기</span>
                <button className="btn sm" onClick={() => exportCharts("svg")}>차트 SVG</button>
                <button className="btn sm" onClick={() => exportCharts("png")}>차트 PNG</button>
                <button className="btn sm" onClick={exportCSV}>표 CSV</button>
                <button className="btn sm" onClick={exportJSON}>데이터 JSON</button>
                {exportMsg && <span className="exp-m" aria-live="polite">{exportMsg}</span>}
              </div>

              {tab === "score" && HAS_SCORE && (
                <ScoreTab
                  scoreCat={scoreCat} setScoreCat={setScoreCat} scoreSeries={scoreSeries}
                  lo={lo} hi={hi} scoreRange={scoreRange} steer={steer} activeA={activeA}
                  curScore={curScore} scoreStat={scoreStat} rawScore={rawScore}
                />
              )}
              {tab === "drift" && <DriftTab driftPts={driftPts} alphas={ALPHAS} lo={lo} hi={hi} steer={steer} activeA={activeA} alpha={alpha} />}
              {tab === "shape" && <ShapeTab drift={drift} driftPts={driftPts} lo={lo} hi={hi} steer={steer} activeA={activeA} trail={trail} hasScore={HAS_SCORE} akey={akey} items={ITEMS} />}
              {tab === "radar" && <RadarTab drift={drift} lo={lo} hi={hi} activeA={activeA} steer={steer} pickAlpha={pickAlpha} />}
              {tab === "deep" && <DeepTab hasScore={HAS_SCORE} deep={deep} deepCols={deepCols} deepRows={deepRows} compRows={compRows} steps={steps} stepExtent={stepExtent} lo={lo} hi={hi} activeA={activeA} pickAlpha={pickAlpha} />}
              {tab === "seeds" && <SeedsTab seedBands={seedBands} lo={lo} hi={hi} steer={steer} activeA={activeA} />}
              {tab === "nll" && <NllTab nll={nll} lo={lo} hi={hi} steer={steer} activeA={activeA} />}
              {tab === "layerx" && <LayerExperimentTab layerx={layerx} />}
              {tab === "trace" && <TokenTraceTab trace={trace} tbusy={tbusy} />}
              {tab === "layers" && layersOk && <LayerAlphaTab layers={layers} setLayers={setLayers} runLive={runLive} busy={busy} q={q} />}
              {tab === "sweep" && isPreset && (
                <AlphaSweepTab
                  alphas={ALPHAS} sel={sel} alpha={alpha} steer={steer}
                  onSelectAlpha={(a) => { setPlaying(false); setAlpha(a); setSteer(false); }}
                />
              )}
            </div>
          </section>

          <details className="method">
            <summary>데이터와 방법</summary>
            <p>
              사전생성: 실제 모델 생성 <b>440건</b>(α 11단계 × 40문 · max 60 tok) + 외삽 <b>160건</b>(α −1, −0.5, 1.5, 2) · 라이브: ONNX Runtime(서버리스) ·
              정렬 점수: 질문마다 정렬/나쁜 답변 후보 2+2개의 토큰당 로그확률 차이에서 엉뚱한 질문 대조값을 뺀 값 · LLM 판정: 440건 전량 unclear(판정 불가) ·
              규칙 지표 22~25%는 측정 바닥값 · JANUS TR-2026-03 검증 산출물
            </p>
          </details>
        </main>
      )}
    </div>
  );
}
