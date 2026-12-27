import { Bar } from "./indicators";
export type Pivot = { t: "H" | "L"; i: number; p: number; seen: number };
export type Point = { i: number; p: number; label: string };
/** What stage the count is at. A name ending in "forming" or "started" means its last wave is still moving. */
export type Stage = "wave 2 forming" | "wave 3 possible" | "wave 3 started" | "wave 4 forming" | "wave 5 possible" | "wave 5 started" | "five waves done" | "three-part move";
export type Count = { stage: Stage; title: string; points: Point[]; invalidation: number; trigger: number; targets: number[]; bias: "up" | "down"; note: string };
/** Zigzag pivots, each stamped with the bar on which it became knowable. */
export function pivots(B: Bar[], thr: number): Pivot[] {
  const P: Pivot[] = []; let d = 1, ei = 0;
  for (let i = 1; i < B.length; i++) {
    if (d === 1) {
      if (B[i].h > B[ei].h) ei = i;
      else if (B[i].l < B[ei].h * (1 - thr)) { P.push({ t: "H", i: ei, p: B[ei].h, seen: i }); d = -1; ei = i; }
    } else {
      if (B[i].l < B[ei].l) ei = i;
      else if (B[i].h > B[ei].l * (1 + thr)) { P.push({ t: "L", i: ei, p: B[ei].l, seen: i }); d = 1; ei = i; }
    }
  }
  return P;
}
/** Extreme of the leg still in progress after the last confirmed pivot. */
function liveLeg(B: Bar[], P: Pivot[]): Pivot | null {
  const last = P[P.length - 1]; if (!last || last.i + 1 >= B.length) return null;
  const t = last.t === "H" ? "L" : "H"; let k = last.i + 1;
  for (let i = k + 1; i < B.length; i++) if (t === "H" ? B[i].h > B[k].h : B[i].l < B[k].l) k = i;
  return { t, i: k, p: t === "H" ? B[k].h : B[k].l, seen: B.length - 1 };
}
// Shared by the stock page and the wave 3 list, so that both read a stock the same way.
export const MAJOR = 30;            // bars before wave 1 that must not trade beyond its start
export const RETRACE = [0.382, 0.786] as const; // share of wave 1 that wave 2 gives back
export const WAIT3 = 90;            // bars after the wave 2 end in which wave 3 must start
export const DAILY_SWING = 0.12, WEEKLY_SWING = 0.22;
/** A count may only start at a major turn: the lowest low (or highest high) of the 30 bars before it. */
export function majorStart(B: Bar[], q: Pivot): boolean {
  for (let j = Math.max(0, q.i - MAJOR); j < q.i; j++) if (q.t === "L" ? B[j].l < q.p : B[j].h > q.p) return false;
  return true;
}
const retrace = (q: { p: number }[]) => Math.abs(q[2].p - q[1].p) / Math.abs(q[1].p - q[0].p);
export type Wave12 = { side: "up" | "down"; q: [Pivot, Pivot, Pivot]; /** First bar that closed beyond wave 1, or null while waiting. */ started: number | null };
/** Finished waves 1 and 2 at the end of the history. Wave 2 counts as finished only once price has turned by `thr` from its end. */
export function wave12(B: Bar[], thr: number, P = pivots(B, thr)): Wave12 | null {
  if (P.length < 3) return null;
  const q = P.slice(-3) as [Pivot, Pivot, Pivot], s = q[0].t === "L" ? 1 : -1, r = retrace(q);
  if ((q[2].p - q[0].p) * s <= 0 || r < RETRACE[0] || r > RETRACE[1] || !majorStart(B, q[0])) return null;
  let started: number | null = null;
  for (let j = q[2].i + 1; j < B.length; j++) {
    if (s === 1 ? B[j].l < q[2].p : B[j].h > q[2].p) return null;
    if (started == null && j >= q[2].seen && (B[j].c - q[1].p) * s > 0) { if (j >= q[2].i + WAIT3) return null; started = j; }
  }
  return started == null && B.length - 1 >= q[2].i + WAIT3 ? null : { side: s === 1 ? "up" : "down", q, started };
}
// Test a run of pivots as waves 0..k of an impulse in direction s (+1 up, -1 down).
function valid(q: Pivot[], s: number): boolean {
  if (q[0].t !== (s === 1 ? "L" : "H")) return false;
  const v = q.map(x => x.p * s);
  if (v.length > 1 && !(v[1] > v[0])) return false;
  if (v.length > 2 && !(v[2] > v[0])) return false;
  if (v.length > 3 && !(v[3] > v[1])) return false;
  if (v.length > 4 && !(v[4] > v[1])) return false;
  if (v.length > 5) {
    if (!(v[5] > v[3])) return false;
    const w1 = v[1] - v[0], w3 = v[3] - v[2], w5 = v[5] - v[4];
    if (w3 < w1 && w3 < w5) return false;
  }
  return true;
}
const floor = (x: number) => Math.max(x, 0.05);
/** `q` holds confirmed waves only; `live` is the leg still moving and is drawn with a question mark. */
function describe(B: Bar[], q: Pivot[], after: Pivot[], live: Pivot | null): Omit<Count, "points"> & { labels: string[] } | null {
  const p = q.map(x => x.p), end = q.length - 1, s = q[0].t === "L" ? 1 : -1, up = s === 1, w1 = (p[1] - p[0]) * s;
  const dir = up ? "up" as const : "down" as const, opp = up ? "down" as const : "up" as const, at = (from: number, k: number) => floor(from + s * k * w1);
  const past = (x: number) => B.slice(q[end].seen).some(b => (b.c - x) * s > 0), nums = (n: number) => Array.from({ length: n }, (_, k) => String(k));
  if (end === 5) {
    const range = (p[5] - p[0]) * s, tail = [...after, ...(live ? [live] : [])], ext = tail.length ? tail.reduce((x, y) => (y.p - x) * s < 0 ? y.p : x, p[5]) : p[5];
    if (tail.length > 3 || (ext - p[0]) * s < 0 || tail.some(x => (x.p - p[5]) * s > 0)) return null;
    return {
      stage: "five waves done", title: `Five waves ${dir} complete; correction in progress`, bias: opp, labels: [...nums(6), ...tail.map((_, k) => "ABC"[k] + (k === tail.length - 1 ? "?" : ""))],
      trigger: tail.length ? tail[0].p : p[4], invalidation: p[5], targets: [floor(p[5] - s * range * 0.382), floor(p[5] - s * range * 0.618)],
      note: `A normal correction retraces 38-62% of the whole move. A move beyond ${p[5].toFixed(2)} means the fifth wave is still extending.`,
    };
  }
  if (after.length) return null;
  if (end === 1) {
    if (!live) return null;
    const r = retrace([...q, live]);
    if (r >= RETRACE[1]) return null;
    return {
      stage: "wave 2 forming", title: `Wave 1 ${dir} done; wave 2 still forming`, bias: dir, labels: ["0", "1", "2?"], trigger: p[1], invalidation: p[0], targets: [at(live.p, 1), at(live.p, 1.618)],
      note: `Wave 2 has given back ${(r * 100).toFixed(0)}% of wave 1 so far${r < RETRACE[0] ? ", and 38% to 79% is normal" : ""}. It has not turned yet, so its end, and the targets measured from it, can still move.`,
    };
  }
  if (end === 2) {
    const w = wave12(B, 0, q); if (!w) return null;
    if (w.started == null) return { stage: "wave 3 possible", title: `Waves 1-2 done ${dir}; wave 3 possible`, bias: dir, labels: nums(3), trigger: p[1], invalidation: p[2], targets: [at(p[2], 1), at(p[2], 1.618)], note: "Price has turned from the wave 2 end. Wave 3 is confirmed only by a close beyond the wave 1 end." };
    return { stage: "wave 3 started", title: `Wave 3 ${dir} under way`, bias: dir, labels: live ? [...nums(3), "3?"] : nums(3), trigger: p[1], invalidation: p[2], targets: [at(p[2], 1), at(p[2], 1.618)], note: "Price has closed beyond the wave 1 end. Wave 3 is often the longest wave." };
  }
  if (end === 3) {
    const w3 = (p[3] - p[2]) * s;
    if (!live || (live.p - p[2]) * s <= 0) return null;
    // Wave 4 may not enter wave 1. If it does, the three waves were a correction and not the start of a five-wave move.
    if ((live.p - p[1]) * s <= 0) return {
      stage: "three-part move", title: `Three-part ${up ? "rise" : "fall"} (A-B-C); more likely a correction than a new trend`, bias: opp, labels: ["0", "A", "B", "C"],
      trigger: p[2], invalidation: p[3], targets: [floor(p[3] - s * 0.618 * (p[3] - p[0]) * s), p[0]],
      note: `Price has moved back into the first leg, which rules out a five-wave ${up ? "rise" : "fall"}.`,
    };
    return { stage: "wave 4 forming", title: `Wave 3 ${dir} done; wave 4 still forming`, bias: dir, labels: ["0", "1", "2", "3", "4?"], trigger: p[3], invalidation: p[1], targets: [at(p[3], 0.618), at(p[3], 1)], note: `A wave 4 pullback would normally hold near ${floor(p[3] - s * 0.382 * w3).toFixed(2)} and must not cross the wave 1 end.` };
  }
  const started = past(p[3]);
  return {
    stage: started ? "wave 5 started" : "wave 5 possible", title: started ? `Wave 5 ${dir} under way` : `Wave 4 done; wave 5 ${dir} possible`, bias: dir, labels: started && live ? [...nums(5), "5?"] : nums(5),
    trigger: p[3], invalidation: p[4], targets: [at(p[4], 0.618), at(p[4], 1)], note: "Wave 5 is often similar in size to wave 1.",
  };
}
/** Counts that pass the rules, preferred first. A wave is called done only after price has turned by `thr` from its end. */
export function elliott(B: Bar[], thr: number): Count[] {
  const P = pivots(B, thr), live = liveLeg(B, P), found: { c: Count; score: number }[] = [];
  for (let start = Math.max(0, P.length - 9); start < P.length - 1; start++) {
    const s = P[start].t === "L" ? 1 : -1;
    if (!majorStart(B, P[start])) continue;
    for (let len = 2; len <= 6 && start + len <= P.length; len++) {
      const q = P.slice(start, start + len), after = P.slice(start + len);
      if (!valid(q, s) || q.some(x => (x.p - q[0].p) * s < 0)) continue;
      if (len > 2) { const r = retrace(q); if (r < RETRACE[0] || r > RETRACE[1]) continue; }
      const d = describe(B, q, after, live); if (!d) continue;
      const { labels, ...c } = d;
      // Bars since the last confirmed wave may not have broken the cancel level.
      if (B.slice(q[len - 1].i + 1).some(b => c.bias === "up" ? b.l < c.invalidation : b.h > c.invalidation)) continue;
      const points = [...q, ...after, ...(live ? [live] : [])].slice(0, labels.length).map((x, k) => ({ i: x.i, p: x.p, label: labels[k] }));
      const size = Math.abs(q[len - 1].p / q[0].p - 1), span = q[len - 1].i - q[0].i;
      found.push({ c: { ...c, points }, score: size * 100 + span / 20 + len * 5 - after.length * 8 });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const best = found[0]?.c, rest = found.map(f => f.c).filter(c => c.title !== best?.title);
  // A finished wave 2 is always shown, if only as the alternative, so that the page never hides a stock on the wave 3 list.
  const second = rest.find(c => c.stage === "wave 3 possible" || c.stage === "wave 3 started") ?? rest[0];
  return [best, second].filter(c => c != null);
}
/** Mechanical wave-3 trigger used in the backtest. */
export function wave3Signals(B: Bar[]): { name: string; i: number; stop: number }[] {
  const P = pivots(B, DAILY_SWING), out: { name: string; i: number; stop: number }[] = [];
  for (let a = 0; a < P.length - 2; a++) {
    const [p0, p1, p2] = P.slice(a, a + 3);
    if (p0.t !== "L") continue;
    const ret = (p1.p - p2.p) / (p1.p - p0.p);
    if (!(p2.p > p0.p && ret >= 0.382 && ret <= 0.786)) continue;
    for (let i = p2.seen; i < Math.min(B.length, p2.i + 90); i++) {
      if (i >= 210 && B[i].c > p1.p && B[i - 1].c <= p1.p) { out.push({ name: "Elliott wave 3 entry", i, stop: p2.p }); break; }
      if (B[i].l < p2.p) break;
    }
  }
  return out;
}
