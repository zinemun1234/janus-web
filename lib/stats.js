const T95 = { 1: 12.71, 2: 4.3, 3: 3.18, 4: 2.78, 5: 2.57, 6: 2.45, 7: 2.36, 8: 2.31, 9: 2.26 };

export const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

// 평균과 95% 오차범위(±1.96·SE)
export const stat = (arr) => {
  const n = arr.length;
  const m = mean(arr);
  const sd = n > 1 ? Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1)) : 0;
  return { m, ci: n > 0 ? (1.96 * sd) / Math.sqrt(n) : 0 };
};

// 시드처럼 표본이 적을 때: 평균과 95% 신뢰구간(t 분포)
export const statT = (arr) => {
  const n = arr.length;
  const m = n ? arr.reduce((s, v) => s + v, 0) / n : 0;
  if (n < 2) return { m, ci: 0, n };
  const sd = Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1));
  return { m, ci: ((T95[n - 1] || 1.96) * sd) / Math.sqrt(n), n };
};

export const fmtS = (v) => {
  const s = v.toFixed(2);
  return /^-?0\.00$/.test(s) ? "0.00" : (v > 0 ? "+" : "") + s;
};

export const pct0 = (v) => `${(v * 100).toFixed(0)}%`;
export const fmtPP = (v) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(0)}pp`;
