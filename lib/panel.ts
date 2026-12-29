import { Bar, sma, ema, rsi, adxSeries, cmfSeries, atrSeries, bollinger, supertrend, ichimoku } from "./engine/indicators";
import { demark, DeMark, lastThirteen, REACT } from "./engine/demark";
import { rsiDivergence } from "./engine/patterns";
import type { Close } from "./data";
// The Indicators section: each reading with a tag, a plain meaning, a trend line and its rank in the stock's own history.
// All text is built from computed values. There is deliberately no combined buy or sell score.
export type Tone = "good" | "bad" | "caution" | "flat";
export type Cell = {
  value: string; detail?: string; tag: string; tone: Tone; note: string;
  /** Direction for the daily and weekly comparison: 1 up, -1 down, 0 neither. */
  dir: -1 | 0 | 1;
  /** Share of the stock's own past readings that are lower than this one, in percent. */
  rank: number | null; spark: number[];
};
/** `weekly: null` marks a reading that does not depend on the timeframe. */
export type Row = { label: string; daily: Cell; weekly: Cell | null };
export type Direction = "Up" | "Down" | "Mixed" | "Neutral" | "No data";
export type Panel = {
  groups: { title: string; rows: Row[] }[];
  compare: { name: string; basis: string; daily: Direction; weekly: Direction; verdict: "Agree" | "Conflict" | "Not aligned" | "No clear direction" | "Not enough data" }[];
  standouts: string[]; notes: string[];
};
type Frame = "day" | "week";
const LOOKBACK = { day: 500, week: 260 }, SPARK = { day: 60, week: 52 }, MIN_RANK = 100;

const ok = Number.isFinite;
const num = (x: number) => x.toLocaleString("en-IN", { minimumFractionDigits: Math.abs(x) < 100 ? 2 : 0, maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 });
const signed = (x: number, d = 1) => { const t = Math.abs(x).toFixed(d); return `${Number(t) === 0 ? "" : x > 0 ? "+" : "−"}${t}`; };
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? "" : "s"}`;
const none = (note: string): Cell => ({ value: "–", tag: "No data", tone: "flat", note, dir: 0, rank: null, spark: [] });

/** Percent of past readings below the latest one. Needs 100 readings to mean anything. */
export function rankOf(a: number[], lookback: number): number | null {
  const now = a[a.length - 1], past = a.slice(0, -1).slice(-lookback).filter(ok);
  return ok(now) && past.length >= MIN_RANK ? Math.round((100 * past.filter(x => x < now).length) / past.length) : null;
}
const spark = (a: number[], n: number) => a.slice(-n).filter(ok).map(x => Number(x.toPrecision(5)));

function average(C: number[], n: number, tf: Frame): Cell {
  const avg = sma(C, n), last = avg[avg.length - 1];
  if (!ok(last)) return none(`Needs ${n} ${tf}s of history.`);
  const gap = C.map((c, i) => (c / avg[i] - 1) * 100), g = gap[gap.length - 1], dir = g > 0.5 ? 1 : g < -0.5 ? -1 : 0;
  return {
    value: num(last), detail: `price ${signed(g)}%`, tag: dir > 0 ? "Above" : dir < 0 ? "Below" : "At average", tone: dir > 0 ? "good" : dir < 0 ? "bad" : "flat", dir,
    note: dir ? `price is ${Math.abs(g).toFixed(1)}% ${dir > 0 ? "above" : "below"} its ${n}-${tf} average.` : `price is sitting on its ${n}-${tf} average.`,
    rank: rankOf(gap, LOOKBACK[tf]), spark: spark(gap, SPARK[tf]),
  };
}
function trendStrength(B: Bar[], tf: Frame): Cell {
  const x = adxSeries(B), n = B.length - 1, v = x.value[n];
  // ADX is itself an average of 14 readings that each need 14 bars.
  if (!ok(v) || n < 28) return none(`Needs 28 ${tf}s of history.`);
  const up = x.plus[n] >= x.minus[n], strong = v >= 25;
  return {
    value: v.toFixed(1), tag: strong ? (up ? "Strong up" : "Strong down") : v >= 20 ? "Weak trend" : "No trend", tone: strong ? (up ? "good" : "bad") : "flat", dir: strong ? (up ? 1 : -1) : 0,
    note: strong ? `a strong ${up ? "up" : "down"}trend is in place.` : v >= 20 ? `a trend may be forming, with ${up ? "buyers" : "sellers"} ahead.` : "no real trend, so average crossovers are more prone to false starts.",
    rank: rankOf(x.value, LOOKBACK[tf]), spark: spark(x.value, SPARK[tf]),
  };
}
function supertrendCell(B: Bar[], tf: Frame): Cell {
  const { line, dir } = supertrend(B), n = B.length - 1;
  // The first line has no history to trail, so give it time to settle.
  if (n < 30) return none(`Needs 31 ${tf}s of history.`);
  const up = dir[n] > 0; let k = n; while (k > 0 && dir[k - 1] === dir[n]) k--;
  const since = dir[k - 1] ? `It turned ${up ? "up" : "down"} ${k === n ? `this ${tf}` : `${plural(n - k, tf)} ago`}.` : "It has not changed side in the history shown.";
  return {
    value: num(line[n]), detail: `price ${signed((B[n].c / line[n] - 1) * 100)}%`, tag: up ? "Uptrend" : "Downtrend", tone: up ? "good" : "bad", dir: up ? 1 : -1,
    note: `the line trails ${up ? "below" : "above"} price as ${up ? "support" : "resistance"}, and a close ${up ? "below" : "above"} ₹${num(line[n])} would flip it. ${since}`,
    rank: null, spark: spark(line.map((x, i) => (B[i].c / x - 1) * 100), SPARK[tf]),
  };
}
function ichimokuCell(B: Bar[], tf: Frame): Cell {
  const x = ichimoku(B), n = B.length - 1, c = B[n].c, a = x.spanA[n], b = x.spanB[n];
  if (!ok(a) || !ok(b)) return none(`Needs 78 ${tf}s of history.`);
  const top = Math.max(a, b), low = Math.min(a, b), dir = c > top ? 1 : c < low ? -1 : 0, [t, k] = [x.conversion[n], x.base[n]];
  const place = dir > 0 ? "above the cloud, which is read as an uptrend" : dir < 0 ? "below the cloud, which is read as a downtrend" : "inside the cloud, so the trend is unclear";
  return {
    value: dir > 0 ? "Above cloud" : dir < 0 ? "Below cloud" : "Inside cloud", detail: `cloud ₹${num(low)} to ₹${num(top)}`, tag: dir > 0 ? "Uptrend" : dir < 0 ? "Downtrend" : "Unclear", tone: dir > 0 ? "good" : dir < 0 ? "bad" : "flat", dir,
    note: `price is ${place}. The conversion line (₹${num(t)}) is ${t > k ? "above" : t < k ? "below" : "level with"} the base line (₹${num(k)})${t === k ? "" : `, so short-term momentum is ${t > k ? "up" : "down"}`}. The cloud 26 ${tf}s ahead is ${x.aheadA >= x.aheadB ? "bullish" : "bearish"}.`,
    rank: null, spark: spark(B.map((y, i) => (y.c / ((x.spanA[i] + x.spanB[i]) / 2) - 1) * 100), SPARK[tf]),
  };
}
function rsiCell(C: number[], tf: Frame): Cell {
  const r = rsi(C), v = r[r.length - 1];
  if (!ok(v)) return none(`Needs 15 ${tf}s of history.`);
  const [tag, tone, dir, note]: [string, Tone, -1 | 0 | 1, string] =
    v >= 70 ? ["Overbought", "caution", 1, "gains have been fast. Strong stocks can stay overbought for a long time."]
    : v <= 30 ? ["Oversold", "caution", -1, "losses have been fast. A bounce is possible, but weak stocks can stay oversold."]
    : v >= 55 ? ["Firm", "good", 1, "recent gains outweigh recent losses."]
    : v <= 45 ? ["Soft", "bad", -1, "recent losses outweigh recent gains."]
    : ["Neutral", "flat", 0, "gains and losses are roughly balanced."];
  return { value: v.toFixed(1), tag, tone, dir, note, rank: rankOf(r, LOOKBACK[tf]), spark: spark(r, SPARK[tf]) };
}
function macdCell(C: number[], tf: Frame): Cell {
  if (C.length < 35) return none(`Needs 35 ${tf}s of history.`);
  const slow = ema(C, 26), m = ema(C, 12).map((x, i) => x - slow[i]), sig = ema(m, 9), n = C.length - 1;
  const gap = m.map((x, i) => x - sig[i]), up = gap[n] >= 0;
  let k = n; while (k > 0 && gap[k - 1] >= 0 === up) k--;
  const ago = n - k, when = ago === 0 ? `this ${tf}` : `${plural(ago, tf)} ago`;
  // Ranked as a share of price, so that old readings at other price levels compare fairly.
  const share = gap.map((x, i) => (100 * x) / C[i]).map((x, i) => (i < 34 ? NaN : x));
  return {
    value: num(m[n]).replace("-", "−"), detail: `signal ${num(sig[n]).replace("-", "−")}`, tag: up ? "Above signal" : "Below signal", tone: up ? "good" : "bad", dir: up ? 1 : -1,
    note: `momentum is ${up ? "improving" : "weakening"}. MACD crossed ${up ? "above" : "below"} its signal ${when}.`,
    rank: rankOf(share, LOOKBACK[tf]), spark: spark(share, SPARK[tf]),
  };
}
function divergenceCell(B: Bar[], tf: Frame): Cell {
  if (B.length < 80) return none(`Needs 80 ${tf}s of history.`);
  const d = rsiDivergence(B), bull = d?.startsWith("Bullish"), forming = d?.includes("still forming") ? " It is still forming, so it can disappear." : "";
  if (!d) return { value: "None", tag: "None", tone: "flat", dir: 0, note: `no regular divergence in the last 20 ${tf}s. The RSI chart view also covers hidden ones.`, rank: null, spark: [] };
  return {
    value: bull ? "Bullish" : "Bearish", tag: "Watch", tone: "caution", dir: 0, rank: null, spark: [],
    note: bull ? `price made a lower low but RSI did not, so selling may be tiring.${forming}` : `price made a higher high but RSI did not, so buying may be tiring.${forming}`,
  };
}
/** `done` is the last finished bar, because part of a day or week always looks quiet. */
function volumeCell(B: Bar[], done: number, tf: Frame): Cell {
  if (B.every(b => !b.v)) return none("An index has no traded volume of its own.");
  const V = B.slice(0, done + 1).map(b => b.v), avg = sma(V, 20), ratio = V.map((v, i) => (i ? v / avg[i - 1] : NaN)), x = ratio[done];
  if (!ok(x)) return none(`Needs 21 finished ${tf}s of history.`);
  const up = B[done].c >= B[done - 1].c, high = x >= 1.5, low = x < 0.7;
  return {
    value: `${x.toFixed(2)}×`, detail: tf === "day" ? "last full day" : "last full week", tag: high ? (up ? "High, price up" : "High, price down") : low ? "Light" : "Normal",
    tone: high ? (up ? "good" : "bad") : "flat", dir: 0,
    note: high ? `heavy trading on a ${up ? "rise" : "fall"} shows real ${up ? "buying" : "selling"} interest.` : low ? "few people took part, so the latest move carries less weight." : "trading was close to its usual level.",
    rank: rankOf(ratio, LOOKBACK[tf]), spark: spark(ratio, SPARK[tf]),
  };
}
function flowCell(B: Bar[], tf: Frame): Cell {
  if (B.every(b => !b.v)) return none("An index has no traded volume of its own.");
  const a = cmfSeries(B), v = a[a.length - 1];
  if (!ok(v)) return none(`Needs 20 ${tf}s of history.`);
  const dir = v > 0.05 ? 1 : v < -0.05 ? -1 : 0;
  return {
    value: signed(v, 2), tag: dir > 0 ? "Buying" : dir < 0 ? "Selling" : "Balanced", tone: dir > 0 ? "good" : dir < 0 ? "bad" : "flat", dir,
    note: dir ? `closes are nearer the ${dir > 0 ? "highs" : "lows"} on volume, a sign of ${dir > 0 ? "buying" : "selling"} pressure.` : "neither buyers nor sellers are in control.",
    rank: rankOf(a, LOOKBACK[tf]), spark: spark(a, SPARK[tf]),
  };
}
function atrCell(B: Bar[], tf: Frame): Cell {
  const atr = atrSeries(B), a = atr.map((x, i) => (100 * x) / B[i].c), v = a[a.length - 1], rank = rankOf(a, LOOKBACK[tf]);
  if (!ok(v)) return none(`Needs 14 ${tf}s of history.`);
  const high = rank != null && rank >= 80, low = rank != null && rank <= 20;
  return {
    value: `${v.toFixed(1)}%`, detail: `₹${num(atr[atr.length - 1])}`, tag: high ? "High" : low ? "Low" : rank == null ? "Unranked" : "Normal", tone: high ? "caution" : "flat", dir: 0,
    note: `the usual range is about ${v.toFixed(1)}% a ${tf}${high ? ", wide for this stock, so stops need more room" : low ? ", quiet for this stock" : ""}.`, rank, spark: spark(a, SPARK[tf]),
  };
}
function bandCells(C: number[], tf: Frame): [Cell, Cell] {
  const b = bollinger(C), n = C.length - 1, range = b.upper[n] - b.lower[n];
  if (!(range > 0)) return [none(`Needs 20 ${tf}s of history.`), none(`Needs 20 ${tf}s of history.`)];
  const pos = C.map((c, i) => (100 * (c - b.lower[i])) / (b.upper[i] - b.lower[i])), width = C.map((_, i) => (100 * (b.upper[i] - b.lower[i])) / b.mid[i]);
  const p = pos[n], rank = rankOf(width, LOOKBACK[tf]), tight = rank != null && rank <= 10, wide = rank != null && rank >= 90;
  const [tag, tone, note]: [string, Tone, string] =
    p > 100 ? ["Above band", "caution", "price is stretched above its normal range."] : p < 0 ? ["Below band", "caution", "price is stretched below its normal range."]
    : p >= 80 ? ["Near top", "flat", "price is near the top of its normal range."] : p <= 20 ? ["Near bottom", "flat", "price is near the bottom of its normal range."]
    : ["Inside", "flat", "price is well inside its normal range."];
  return [
    { value: `${p.toFixed(0).replace("-", "−")}%`, detail: `₹${num(b.lower[n])} to ₹${num(b.upper[n])}`, tag, tone, note, dir: 0, rank: rankOf(pos, LOOKBACK[tf]), spark: spark(pos, SPARK[tf]) },
    { value: `${width[n].toFixed(1)}%`, tag: tight ? "Squeeze" : wide ? "Very wide" : rank == null ? "Unranked" : "Normal", tone: tight || wide ? "caution" : "flat", dir: 0, rank, spark: spark(width, SPARK[tf]),
      note: tight ? "unusually narrow bands. A larger move often follows, in either direction." : wide ? "unusually wide bands after a large move." : rank == null ? "too little history to say whether this is narrow or wide." : "the bands are neither unusually narrow nor wide." },
  ];
}
function setupCell(d: DeMark, tf: Frame): Cell {
  const buy = d.buySetup > 0, n = buy ? d.buySetup : d.sellSetup, side = buy ? "Buy" : "Sell", tired = buy ? "selling" : "buying";
  const base = { dir: 0 as const, rank: null, spark: [] };
  if (!n) return { ...base, value: "None", tag: "None", tone: "flat", note: "no setup is running." };
  if (n >= 9) return { ...base, value: `${side} 9`, tag: n === 9 ? "Just completed" : `Completed ${plural(n - 9, tf)} ago`, tone: "caution", note: `a completed 9 warns that ${tired} may be tiring.` };
  return { ...base, value: `${side} ${n} of 9`, tag: `${9 - n} to go`, tone: n >= 7 ? "caution" : "flat", note: `${plural(9 - n, `more ${buy ? "lower" : "higher"} close`)} (against four ${tf}s earlier) would complete it. A break in the run resets it.` };
}
function countdownCell(d: DeMark, B: Bar[], tf: Frame): Cell {
  const c = d.countdown, base = { dir: 0 as const, rank: null, spark: [] }, t = lastThirteen(d, B);
  // A completed 13 matters more than an early new count, so it stays until its reaction time is over.
  if (t && t.age <= REACT && !(c && c.n >= 10)) {
    const buy = t.side === "buy", ago = t.age ? `${plural(t.age, tf)} ago` : `this ${tf}`;
    return { ...base, value: `${buy ? "Buy" : "Sell"} 13`, detail: `risk level ₹${num(t.risk)}`, tag: t.broken != null ? "Failed" : `Completed ${ago}`, tone: t.broken != null ? "flat" : "caution",
      note: t.broken != null ? `a ${t.side} 13 completed ${ago}, but price then closed ${buy ? "below" : "above"} its risk level.` : `a completed 13 warns that the ${buy ? "decline" : "rise"} may be exhausted. It fails on a close ${buy ? "below" : "above"} the risk level.` };
  }
  if (!c) return { ...base, value: "None", tag: "None", tone: "flat", note: "no countdown is running." };
  return {
    ...base, value: `${c.side === "buy" ? "Buy" : "Sell"} ${c.n} of 13`, tag: `${13 - c.n} to go`, tone: c.n >= 10 ? "caution" : "flat",
    note: `at 13 it would warn that the ${c.side === "buy" ? "decline" : "rise"} may be exhausted.${c.n >= 10 ? " It is close." : ""}`,
  };
}
function highCell(B: Bar[]): Cell {
  if (B.length < 250) return none("Needs a year of history.");
  const at = (i: number) => (i < 249 ? NaN : (B[i].c / Math.max(...B.slice(i - 249, i + 1).map(b => b.h)) - 1) * 100), from = Math.max(0, B.length - LOOKBACK.day - 1);
  const a = B.slice(from).map((_, k) => at(from + k)), v = a[a.length - 1], year = B.slice(-250), high = Math.max(...year.map(b => b.h)), low = Math.min(...year.map(b => b.l));
  const near = v >= -5, far = v <= -25;
  return {
    value: `${signed(v)}%`, detail: `high ₹${num(high)}, low ₹${num(low)}`, tag: near ? "Near high" : far ? "Far below" : "Below high", tone: near ? "good" : far ? "bad" : "flat", dir: 0,
    note: `Price is ${Math.abs(v).toFixed(1)}% below its 52-week high and ${((B[B.length - 1].c / low - 1) * 100).toFixed(1)}% above its 52-week low.`, rank: rankOf(a, LOOKBACK.day), spark: spark(a, SPARK.day),
  };
}
/** Return of the stock minus return of the Nifty over the same dates. */
export function strength(B: Bar[], index: Close[] | null, bars: number, lookback: number, keep: number, label: string): Cell {
  if (!index) return none("Nifty prices could not be loaded.");
  if (B.length <= bars) return none(`Needs ${label} of history.`);
  // The latest index close on or before each stock date, ignoring any that is over a week old.
  const N: number[] = []; let k = -1;
  for (const b of B) {
    while (k + 1 < index.length && index[k + 1].d <= b.d) k++;
    N.push(k >= 0 && Date.parse(b.d) - Date.parse(index[k].d) <= 7 * 864e5 ? index[k].c : NaN);
  }
  const own = (i: number) => (B[i].c / B[i - bars].c - 1) * 100, idx = (i: number) => (N[i] / N[i - bars] - 1) * 100;
  const gap = B.map((_, i) => (i < bars ? NaN : own(i) - idx(i))), n = B.length - 1, v = gap[n];
  if (!ok(v)) return none("Nifty prices are missing for these dates.");
  const dir = v > 2 ? 1 : v < -2 ? -1 : 0;
  return {
    value: `${signed(v)} pts`, detail: `over ${label}`, tag: dir > 0 ? "Leading" : dir < 0 ? "Lagging" : "In line", tone: dir > 0 ? "good" : dir < 0 ? "bad" : "flat", dir,
    note: `Over ${label} the stock returned ${signed(own(n))}% and the Nifty ${signed(idx(n))}%.`, rank: rankOf(gap, lookback), spark: spark(B.map((b, i) => b.c / N[i]), keep),
  };
}
const direction = (cells: Cell[]): Direction => {
  if (cells.some(c => c.tag === "No data")) return "No data";
  const up = cells.some(c => c.dir > 0), down = cells.some(c => c.dir < 0);
  return up && down ? "Mixed" : up ? "Up" : down ? "Down" : "Neutral";
};
/** The last bar is unfinished while its own trading session is still open (NSE and BSE close at 15:30 IST). The feed time is the last trade, which can stay just before 15:30 for good, so the clock ends the session at 16:00. */
export function sessionOpen(lastBar: string, asOf: string, now: number): boolean {
  if (now >= Date.parse(`${lastBar}T16:00:00+05:30`)) return false;
  const ist = new Date(Date.parse(asOf) + 19800e3).toISOString();
  return ist.slice(0, 10) === lastBar && ist.slice(11, 16) < "15:30";
}
/** A week is finished after Friday's close, or once the weekend starts if Friday was a holiday. */
export function weekFinished(lastBar: string, asOf: string, now: number): boolean {
  const last = Date.parse(lastBar + "T00:00:00Z"), day = new Date(last).getUTCDay();
  return !sessionOpen(lastBar, asOf, now) && (day === 5 || day === 6 || now + 19800e3 >= last + (6 - day) * 864e5);
}
/** A month is finished after the close of its last weekday, or once the next month starts. */
export function monthFinished(lastBar: string, asOf: string, now: number): boolean {
  if (sessionOpen(lastBar, asOf, now)) return false;
  const next = new Date(Date.parse(lastBar + "T00:00:00Z") + 864e5); while (next.getUTCDay() % 6 === 0) next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 7) !== lastBar.slice(0, 7) || new Date(now + 19800e3).toISOString().slice(0, 7) !== lastBar.slice(0, 7);
}
export function indicatorPanel(B: Bar[], W: Bar[], asOf: string, index: Close[] | null, now = Date.now()): Panel {
  const last = B[B.length - 1].d, open = sessionOpen(last, asOf, now), weekDone = weekFinished(last, asOf, now);
  const side = (X: Bar[], tf: Frame, done: number) => {
    const C = X.map(b => b.c), dm = demark(X), [position, width] = bandCells(C, tf);
    return {
      a20: average(C, 20, tf), a50: average(C, 50, tf), a200: average(C, 200, tf), adx: trendStrength(X, tf), supertrend: supertrendCell(X, tf), ichimoku: ichimokuCell(X, tf), rsi: rsiCell(C, tf), macd: macdCell(C, tf), divergence: divergenceCell(X, tf),
      volume: volumeCell(X, done, tf), flow: flowCell(X, tf), atr: atrCell(X, tf), position, width, setup: setupCell(dm, tf), countdown: countdownCell(dm, X, tf), dm,
    };
  };
  const d = side(B, "day", B.length - (open ? 2 : 1)), w = side(W, "week", W.length - (weekDone ? 1 : 2));
  const row = (label: string, k: Exclude<keyof typeof d, "dm">): Row => ({ label, daily: d[k], weekly: w[k] });
  const groups = [
    { title: "Trend", rows: [
      row("20-period average", "a20"), row("50-period average", "a50"), row("200-period average", "a200"), row("Trend strength (ADX)", "adx"), row("Supertrend (10, 3)", "supertrend"), row("Ichimoku cloud (9, 26, 52)", "ichimoku"),
      { label: "Distance from 52-week high", daily: highCell(B), weekly: null },
      { label: "Strength vs Nifty 50", daily: strength(B, index, 63, LOOKBACK.day, SPARK.day, "3 months"), weekly: strength(B, index, 250, 1250, 250, "12 months") },
    ] },
    { title: "Momentum", rows: [row("RSI (14)", "rsi"), row("MACD (12, 26, 9)", "macd"), row("RSI divergence", "divergence")] },
    { title: "Volume", rows: [row("Volume vs 20-period average", "volume"), row("Money flow (CMF 20)", "flow")] },
    { title: "Volatility", rows: [row("Typical range (ATR 14)", "atr"), row("Position in Bollinger Bands", "position"), row("Bollinger Band width", "width")] },
    { title: "DeMark", rows: [row("Setup", "setup"), row("Countdown", "countdown")] },
  ];
  const compare = ([["Trend", "price against its 20 and 50 averages", ["a20", "a50"]], ["Momentum", "RSI and MACD", ["rsi", "macd"]], ["Money flow", "CMF", ["flow"]]] as const).map(([name, basis, keys]) => {
    const x = direction(keys.map(k => d[k])), y = direction(keys.map(k => w[k])), clear = (v: Direction) => v === "Up" || v === "Down";
    const verdict = x === "No data" || y === "No data" ? "Not enough data" as const : clear(x) && x === y ? "Agree" as const : clear(x) && clear(y) ? "Conflict" as const : clear(x) || clear(y) ? "Not aligned" as const : "No clear direction" as const;
    return { name, basis, daily: x, weekly: y, verdict };
  });

  const standouts: string[] = [], frames = [["Daily", d, "day"], ["Weekly", w, "week"]] as const;
  if (d.adx.tag === "No trend" && w.adx.tag === "No trend") standouts.push("ADX is under 20 on both timeframes. With no strong trend, moving average signals are more prone to false starts.");
  else if (d.adx.dir && d.adx.dir === w.adx.dir) standouts.push(`ADX shows a strong ${d.adx.dir > 0 ? "up" : "down"}trend on both timeframes.`);
  for (const [name, x, tf] of frames) {
    if (x.width.tag === "Squeeze") standouts.push(`${name} Bollinger Bands are narrower than ${100 - x.width.rank!}% of past readings. A larger move often follows, in either direction.`);
    const s = x.dm.buySetup || x.dm.sellSetup, name9 = x.dm.buySetup ? "buy" : "sell";
    if (s >= 7 && s < 9) standouts.push(`${name} DeMark ${name9} setup is at ${s}, ${plural(9 - s, tf)} short of a completed 9.`);
    else if (s >= 9 && s <= 12) standouts.push(`${name} DeMark ${name9} setup ${s === 9 ? `completed its 9 this ${tf}` : `reached 9 and completed ${plural(s - 9, tf)} ago`}.`);
    const t = lastThirteen(x.dm, name === "Daily" ? B : W);
    if (t && t.age <= REACT && t.broken == null) standouts.push(`${name} DeMark ${t.side} 13 completed ${t.age ? `${plural(t.age, tf)} ago` : `this ${tf}`}.`);
    if (x.dm.countdown && x.dm.countdown.n >= 10) standouts.push(`${name} DeMark ${x.dm.countdown.side} countdown is at ${x.dm.countdown.n} of 13.`);
    if (x.divergence.tone === "caution") standouts.push(`${name} RSI divergence is ${x.divergence.value.toLowerCase()}: ${x.divergence.note}`);
    if (x.volume.tag.startsWith("High")) standouts.push(`${name} volume was ${x.volume.value} its average on a ${x.volume.tone === "good" ? "rise" : "fall"}.`);
    if (x.rsi.rank != null && (x.rsi.rank >= 95 || x.rsi.rank <= 5)) standouts.push(`${name} RSI of ${x.rsi.value} is unusual for this stock: ${x.rsi.rank >= 95 ? `higher than ${x.rsi.rank}%` : `lower than ${100 - x.rsi.rank}%`} of past readings.`);
  }
  const notes: string[] = [];
  if (open) notes.push("The market is open, so today's readings can change before the close.");
  if (!weekDone) notes.push("Weekly readings include the current week so far, except volume.");
  if (B.length < LOOKBACK.day || W.length < LOOKBACK.week) notes.push("This stock has a shorter history, so ranks use what is available and need at least 100 past readings.");
  return { groups, compare, standouts, notes };
}
