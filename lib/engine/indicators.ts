export type Bar = { d: string; o: number; h: number; l: number; c: number; v: number };
export function sma(a: number[], n: number): number[] {
  const out = new Array(a.length).fill(NaN); let s = 0;
  for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
export function ema(a: number[], n: number): number[] {
  const k = 2 / (n + 1); const out: number[] = []; let e = a[0];
  for (const x of a) { e = x * k + e * (1 - k); out.push(e); }
  return out;
}
/** An EMA for drawing: starts from the simple average of the first n values, and is empty before that. */
export function emaLine(a: number[], n: number): number[] {
  if (a.length < n) return a.map(() => NaN);
  return [...new Array(n - 1).fill(NaN), ...ema([a.slice(0, n).reduce((s, x) => s + x, 0) / n, ...a.slice(n)], n)];
}
export function rsi(c: number[], n = 14): number[] {
  const out = new Array(c.length).fill(NaN); let au = 0, ad = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { au += u / n; ad += w / n; } else { au = (au * (n - 1) + u) / n; ad = (ad * (n - 1) + w) / n; }
    if (i >= n) out[i] = ad ? 100 - 100 / (1 + au / ad) : 100;
  }
  return out;
}
export function trueRange(B: Bar[]): number[] {
  return B.map((b, i) => i ? Math.max(b.h - b.l, Math.abs(b.h - B[i - 1].c), Math.abs(b.l - B[i - 1].c)) : b.h - b.l);
}
/** Average true range with Wilder's smoothing: a plain average of the first n bars, then (previous x (n - 1) + today) / n. */
export function atrSeries(B: Bar[], n = 14): number[] {
  const t = trueRange(B), out = new Array<number>(B.length).fill(NaN); let a = 0;
  for (let i = 0; i < t.length; i++) { a = i < n ? a + t[i] / n : (a * (n - 1) + t[i]) / n; if (i >= n - 1) out[i] = a; }
  return out;
}
/** ADX with its two direction lines. `value` is NaN until n bars have passed. */
export function adxSeries(B: Bar[], n = 14): { value: number[]; plus: number[]; minus: number[] } {
  const nan = () => new Array<number>(B.length).fill(NaN), out = { value: nan(), plus: nan(), minus: nan() };
  let tr = 0, p = 0, m = 0, a = 0, k = 0; const t = trueRange(B);
  for (let i = 1; i < B.length; i++) {
    const up = B[i].h - B[i - 1].h, dn = B[i - 1].l - B[i].l;
    const pdm = up > dn && up > 0 ? up : 0, mdm = dn > up && dn > 0 ? dn : 0;
    // Wilder: plain sums of the first n bars, smoothed after that.
    const keep = i > n ? 1 - 1 / n : 1; tr = tr * keep + t[i]; p = p * keep + pdm; m = m * keep + mdm;
    if (i >= n && tr) {
      const dx = p + m ? (100 * Math.abs(p - m)) / (p + m) : 0; k++; a = k <= n ? a + (dx - a) / k : (a * (n - 1) + dx) / n;
      out.value[i] = a; out.plus[i] = (100 * p) / tr; out.minus[i] = (100 * m) / tr;
    }
  }
  return out;
}
export function adx(B: Bar[], n = 14): number {
  return adxSeries(B, n).value.findLast(Number.isFinite) ?? 0;
}
export function cmfSeries(B: Bar[], n = 20): number[] {
  const flow = sma(B.map(b => { const r = b.h - b.l; return r ? (((b.c - b.l) - (b.h - b.c)) / r) * b.v : 0; }), n), vol = sma(B.map(b => b.v), n);
  return flow.map((x, i) => (vol[i] ? x / vol[i] : NaN));
}
export function cmf(B: Bar[], n = 20): number {
  let mf = 0, v = 0;
  for (const b of B.slice(-n)) { const r = b.h - b.l; mf += r ? (((b.c - b.l) - (b.h - b.c)) / r) * b.v : 0; v += b.v; }
  return v ? mf / v : 0;
}
/** Bollinger Bands: average plus and minus k population standard deviations. */
export function bollinger(c: number[], n = 20, k = 2): { mid: number[]; upper: number[]; lower: number[] } {
  const mid = sma(c, n);
  const sd = mid.map((m, i) => Number.isFinite(m) ? Math.sqrt(c.slice(i - n + 1, i + 1).reduce((s, x) => s + (x - m) ** 2, 0) / n) : NaN);
  return { mid, upper: mid.map((m, i) => m + k * sd[i]), lower: mid.map((m, i) => m - k * sd[i]) };
}
/** Supertrend: a trailing line k ATRs from the middle of the bar. It only tightens, and flips side when a close crosses it. dir is 0 until ATR exists. */
export function supertrend(B: Bar[], n = 10, k = 3): { line: number[]; dir: (-1 | 0 | 1)[] } {
  const atr = atrSeries(B, n), line = new Array<number>(B.length).fill(NaN), dir = new Array<-1 | 0 | 1>(B.length).fill(0); let up = NaN, lo = NaN, d: -1 | 1 = 1;
  for (let i = n - 1; i < B.length; i++) {
    const mid = (B[i].h + B[i].l) / 2, u = mid + k * atr[i], l = mid - k * atr[i], before = B[i - 1]?.c, first = i === n - 1, [pu, pl] = [up, lo];
    up = first || u < pu || before > pu ? u : pu; lo = first || l > pl || before < pl ? l : pl;
    d = first ? (B[i].c >= mid ? 1 : -1) : d > 0 ? (B[i].c < lo ? -1 : 1) : B[i].c > up ? 1 : -1;
    line[i] = d > 0 ? lo : up; dir[i] = d;
  }
  return { line, dir };
}
/** Ichimoku (9, 26, 52). spanA and spanB are the cloud drawn at each bar, worked out 26 bars earlier. aheadA and aheadB are the newest cloud, 26 bars in the future. */
export function ichimoku(B: Bar[]): { conversion: number[]; base: number[]; spanA: number[]; spanB: number[]; aheadA: number; aheadB: number } {
  const mid = (n: number) => B.map((_, i) => { if (i < n - 1) return NaN; let h = -Infinity, l = Infinity; for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, B[j].h); l = Math.min(l, B[j].l); } return (h + l) / 2; });
  const conversion = mid(9), base = mid(26), a = conversion.map((x, i) => (x + base[i]) / 2), b = mid(52), shift = (x: number[]) => x.map((_, i) => (i < 26 ? NaN : x[i - 26])), n = B.length - 1;
  return { conversion, base, spanA: shift(a), spanB: shift(b), aheadA: a[n], aheadB: b[n] };
}
export function weekly(B: Bar[]): Bar[] {
  const W: Bar[] = [];
  for (const b of B) {
    const t = new Date(b.d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    const k = t.toISOString().slice(0, 10), w = W[W.length - 1];
    if (w && w.d === k) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; w.v += b.v; }
    else W.push({ ...b, d: k });
  }
  return W;
}
/** Calendar months, each dated by its first trading day. */
export function monthly(B: Bar[]): Bar[] {
  const M: Bar[] = [];
  for (const b of B) {
    const m = M[M.length - 1];
    if (m && m.d.slice(0, 7) === b.d.slice(0, 7)) { m.h = Math.max(m.h, b.h); m.l = Math.min(m.l, b.l); m.c = b.c; m.v += b.v; }
    else M.push({ ...b });
  }
  return M;
}
