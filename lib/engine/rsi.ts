import { Bar, rsi } from "./indicators";
// RSI study: regular and hidden divergences with trade levels, failure swings, 50-line crosses,
// overbought and oversold spells, RSI range and RSI trendline breaks. RSI is always 14 periods.
export type Side = "up" | "down";
export type Swing = { i: number; c: number; r: number };
export type Kind = "Regular bullish" | "Hidden bullish" | "Regular bearish" | "Hidden bearish";
export type Status = "forming" | "waiting" | "triggered" | "target 1 reached" | "target 2 reached" | "stopped" | "cancelled" | "expired";
export type Divergence = {
  kind: Kind; side: Side; a: Swing; b: Swing;
  /** Bar on which the second swing had held for HOLD bars, or null while it is still forming. */
  seen: number | null;
  mid: { i: number; c: number }; trigger: number; stop: number; targets: [number, number];
  triggered: number | null; hit1: boolean; status: Status; ended: number | null;
};
/** "flat" marks overbought and oversold readings, which do not point one way on their own. */
export type RsiEvent = { name: string; side: Side | "flat"; i: number };
export type Trendline = { side: Side; a: Swing; b: Swing; slope: number; broken: number | null };

export const HOLD = 5;       // bars a swing must stand out from on each side
export const MIN_GAP = 3;    // RSI points between the two swings
export const WAIT = 40;      // bars a confirmed divergence may wait for its trigger
export const LIFE = 60;      // bars a triggered divergence is followed
const NEAR = 5, FAR = 60, WARM = 50; // Wilder smoothing needs time to settle

/** Turning points of `x`: the extreme of HOLD bars before and `after` bars after. */
function swings(x: number[], low: boolean, from: number, to: number, after = HOLD): number[] {
  const s = low ? 1 : -1, out: number[] = [];
  for (let i = Math.max(from, HOLD); i <= to; i++) {
    let ok = Number.isFinite(x[i - HOLD]);
    for (let j = i - HOLD; ok && j < i; j++) if (x[j] * s <= x[i] * s) ok = false;
    for (let j = i + 1; ok && j <= Math.min(i + after, x.length - 1); j++) if (x[j] * s < x[i] * s) ok = false;
    if (ok) out.push(i);
  }
  return out;
}
/** No bar between two swings may close clearly through the line that joins them, on price or on RSI. */
function clean(C: number[], r: number[], a: number, b: number, s: number) {
  const mc = (C[b] - C[a]) / (b - a), mr = (r[b] - r[a]) / (b - a);
  for (let j = a + 1; j < b; j++) {
    if ((C[j] - (C[a] + mc * (j - a))) * s < -0.01 * C[a] || (r[j] - (r[a] + mr * (j - a))) * s < -2) return false;
  }
  return true;
}
function kindOf(C: number[], r: number[], a: number, b: number, low: boolean): Kind | null {
  const dc = C[b] - C[a], dr = r[b] - r[a];
  if (Math.abs(dr) < MIN_GAP) return null;
  // A regular divergence reverses a move, so RSI must have been weak (or strong) at the first swing.
  if (low) return dc < 0 && dr > 0 && r[a] < 45 ? "Regular bullish" : dc > 0 && dr < 0 ? "Hidden bullish" : null;
  return dc > 0 && dr < 0 && r[a] > 55 ? "Regular bearish" : dc < 0 && dr > 0 ? "Hidden bearish" : null;
}
function build(B: Bar[], C: number[], r: number[], a: number, b: number, kind: Kind, low: boolean, done: number): Divergence {
  const n = B.length, s = low ? 1 : -1, seen = b + HOLD < done ? b + HOLD : null, known = seen ?? n - 1;
  let m = a + 1; for (let j = a + 2; j < b; j++) if (C[j] * s > C[m] * s) m = j;
  let stop = low ? B[b].l : B[b].h;
  for (let j = b - HOLD; j <= known; j++) stop = low ? Math.min(stop, B[j].l) : Math.max(stop, B[j].h);
  const trigger = C[m], risk = (trigger - stop) * s, at = (x: number) => Math.max(trigger + s * x * risk, 0.05);
  const d: Divergence = {
    kind, side: low ? "up" : "down", a: { i: a, c: C[a], r: r[a] }, b: { i: b, c: C[b], r: r[b] }, seen,
    mid: { i: m, c: C[m] }, trigger, stop, targets: [at(1), at(2)], triggered: null, hit1: false, status: seen == null ? "forming" : "waiting", ended: null,
  };
  if (seen == null) return d;
  const through = (x: Bar) => (low ? x.l <= stop : x.h >= stop);
  for (let j = seen; j < n; j++) {
    if (d.triggered == null) {
      if (j > seen && through(B[j])) { d.status = "cancelled"; d.ended = j; break; }
      if (j < done && (C[j] - trigger) * s > 0) { d.triggered = j; d.status = "triggered"; }
      else if (j - seen >= WAIT) { d.status = "expired"; d.ended = j; break; }
      continue;
    }
    // If one bar touches both the stop and a target, the stop counts.
    if (through(B[j])) { d.status = "stopped"; d.ended = j; break; }
    if (low ? B[j].h >= d.targets[1] : B[j].l <= d.targets[1]) { d.hit1 = true; d.status = "target 2 reached"; d.ended = j; break; }
    if (low ? B[j].h >= d.targets[0] : B[j].l <= d.targets[0]) { d.hit1 = true; d.status = "target 1 reached"; }
    if (j - d.triggered >= LIFE) { if (d.status === "triggered") d.status = "expired"; d.ended = j; break; }
  }
  return d;
}
/** Every divergence in the history, oldest first. Those with `seen` set never change identity later. Only the first `done` bars are finished, and only those can confirm or trigger. */
export function divergences(B: Bar[], r = rsi(B.map(b => b.c)), done = B.length): Divergence[] {
  const C = B.map(b => b.c), n = B.length, out: Divergence[] = [];
  for (const low of [true, false]) {
    const P = swings(C, low, WARM, n - 1);
    P.forEach((b, k) => {
      for (let q = k - 1; q >= 0 && b - P[q] <= FAR; q--) {
        const a = P[q]; if (b - a < NEAR) continue;
        const kind = kindOf(C, r, a, b, low);
        if (kind && clean(C, r, a, b, low ? 1 : -1)) { out.push(build(B, C, r, a, b, kind, low, done)); break; }
      }
    });
  }
  return out.sort((x, y) => x.b.i - y.b.i);
}
/** One line for the Indicators table: the newest regular divergence from the last 20 bars that still stands. */
export function rsiDivergence(B: Bar[]): string | null {
  if (B.length < 80) return null;
  const d = divergences(B).filter(x => x.kind.startsWith("Regular") && x.b.i >= B.length - 20 && !["cancelled", "stopped"].includes(x.status)).at(-1);
  if (!d) return null;
  const tail = d.seen == null ? " (still forming)" : "";
  return (d.side === "up" ? "Bullish: price made a lower low, RSI did not" : "Bearish: price made a higher high, RSI did not") + tail;
}

export type Range = "bull" | "bear" | "mixed";
/** Bull range: over 60 bars RSI held 40 and reached 70. Bear range: it stayed under 60 and reached 30. */
export function rsiRange(r: number[], i = r.length - 1): { range: Range; low: number; high: number } | null {
  if (i < 60 + 14) return null;
  const w = r.slice(i - 59, i + 1), low = Math.min(...w), high = Math.max(...w);
  return { range: low >= 40 && high >= 70 ? "bull" : high <= 60 && low <= 30 ? "bear" : "mixed", low, high };
}
/** Failure swings: RSI leaves an extreme, pulls back without returning to it, then breaks its own last turn. */
function failureSwings(r: number[], side: Side): RsiEvent[] {
  const out: RsiEvent[] = [], x = side === "up" ? r : r.map(v => 100 - v);
  let left = -1, peak = 0, pulled = false; // bar RSI came back above 30, and the bounce high since
  for (let i = WARM; i < x.length; i++) {
    if (x[i] < 30) { left = -1; continue; }
    if (x[i - 1] < 30) { left = i; peak = x[i]; pulled = false; continue; }
    if (left < 0) continue;
    if (i - left > WAIT) { left = -1; continue; }
    if (pulled && x[i] > peak) { out.push({ name: side === "up" ? "Bullish failure swing" : "Bearish failure swing", side, i }); left = -1; continue; }
    if (x[i] > peak) peak = x[i];
    else if (peak - x[i] >= MIN_GAP) pulled = true;
  }
  return out;
}
/** Trendlines through two falling RSI highs (or rising lows), and the bar on which RSI broke each one. */
export function trendlines(r: number[]): Trendline[] {
  const out: Trendline[] = [], n = r.length;
  for (const side of ["up", "down"] as const) {
    const s = side === "up" ? 1 : -1, P = swings(r, side === "down", WARM, n - 1 - HOLD);
    P.forEach((b, k) => {
      const a = P[k - 1]; if (a == null || b - a < 10 || b - a > FAR || (r[a] - r[b]) * s < MIN_GAP) return;
      const slope = (r[b] - r[a]) / (b - a), over = (i: number) => (r[i] - (r[a] + slope * (i - a))) * s;
      for (let j = a + 1; j < b + HOLD; j++) if (j !== b && over(j) > (j < b ? 1 : 0)) return;
      const line: Trendline = { side, a: { i: a, c: NaN, r: r[a] }, b: { i: b, c: NaN, r: r[b] }, slope, broken: null };
      for (let j = b + HOLD; j < n; j++) {
        if (j > b + WAIT) return;
        if (over(j) > 0) { line.broken = j; break; }
      }
      out.push(line);
    });
  }
  return out.sort((x, y) => x.b.i - y.b.i);
}
/** All dated RSI signals other than divergences, oldest first. The same name needs 10 bars between signals. */
export function rsiEvents(r: number[]): RsiEvent[] {
  const raw: RsiEvent[] = [...failureSwings(r, "up"), ...failureSwings(r, "down")];
  for (const t of trendlines(r)) if (t.broken != null) raw.push({ name: t.side === "up" ? "RSI breaks above its falling trendline" : "RSI breaks below its rising trendline", side: t.side, i: t.broken });
  let was = rsiRange(r, WARM + 60)?.range;
  for (let i = WARM; i < r.length; i++) {
    const p = r[i - 1], v = r[i], add = (name: string, side: RsiEvent["side"]) => raw.push({ name, side, i });
    if (p <= 50 && v > 50) add("RSI crosses above 50", "up");
    if (p >= 50 && v < 50) add("RSI crosses below 50", "down");
    if (p <= 70 && v > 70) add("RSI rises above 70", "flat");
    if (p >= 70 && v < 70) add("RSI falls back below 70", "flat");
    if (p >= 30 && v < 30) add("RSI falls below 30", "flat");
    if (p < 30 && v >= 30) add("RSI recovers above 30", "flat");
    if (i > WARM + 60) {
      const now = rsiRange(r, i)!.range;
      if (now !== was && now !== "mixed") add(now === "bull" ? "RSI enters a bull range" : "RSI enters a bear range", now === "bull" ? "up" : "down");
      was = now;
    }
  }
  raw.sort((a, b) => a.i - b.i);
  const last: Record<string, number> = {};
  return raw.filter(e => e.i - (last[e.name] ?? -99) >= 10 && ((last[e.name] = e.i), true));
}
/** The overbought (above 70) or oversold (below 30) spell in progress, and the last finished one. */
export function spells(r: number[]) {
  const all: { side: "overbought" | "oversold"; from: number; to: number; extreme: number }[] = [];
  for (let i = WARM; i < r.length; i++) {
    const side = r[i] > 70 ? "overbought" : r[i] < 30 ? "oversold" : null; if (!side) continue;
    const z = all[all.length - 1];
    if (z && z.side === side && z.to === i - 1) { z.to = i; z.extreme = side === "overbought" ? Math.max(z.extreme, r[i]) : Math.min(z.extreme, r[i]); }
    else all.push({ side, from: i, to: i, extreme: r[i] });
  }
  const now = all.at(-1)?.to === r.length - 1 ? all.at(-1)! : null;
  return { now, last: (now ? all.at(-2) : all.at(-1)) ?? null };
}
