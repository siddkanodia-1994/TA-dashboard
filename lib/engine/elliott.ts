import { Bar } from "./indicators";
export type Pivot = { t: "H" | "L"; i: number; p: number; seen: number };
export type Point = { i: number; p: number; label: string };
export type Count = { title: string; points: Point[]; invalidation: number; trigger: number; targets: number[]; bias: "up" | "down"; note: string };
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
/** Confirmed pivots plus the extreme of the leg still in progress. */
function withLive(B: Bar[], P: Pivot[]): Pivot[] {
  if (!P.length) return P;
  const last = P[P.length - 1], t = last.t === "H" ? "L" : "H";
  let k = last.i + 1; if (k >= B.length) return P;
  for (let i = k + 1; i < B.length; i++) if (t === "H" ? B[i].h > B[k].h : B[i].l < B[k].l) k = i;
  return [...P, { t, i: k, p: t === "H" ? B[k].h : B[k].l, seen: B.length - 1 }];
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
function describe(q: Pivot[], s: number, all: Pivot[], price: number): Count | null {
  const p = q.map(x => x.p), end = q.length - 1, f = (x: number) => Math.max(x, 0.05);
  const points: Point[] = q.map((x, k) => ({ i: x.i, p: x.p, label: k === 0 ? "0" : String(k) }));
  const dir = s === 1 ? "up" : "down", opp = s === 1 ? "down" : "up";
  if (end === 5) {
    const after = all.slice(all.indexOf(q[5]) + 1, all.indexOf(q[5]) + 4);
    after.forEach((x, k) => points.push({ i: x.i, p: x.p, label: "ABC"[k] }));
    const range = (p[5] - p[0]) * s;
    const r = (k: number) => f(p[5] - s * range * k);
    const ext = after.length ? (s === 1 ? Math.min(...after.map(x => x.p)) : Math.max(...after.map(x => x.p))) : p[5];
    if ((ext - p[0]) * s < 0) return null;
    const bias: "up" | "down" = opp;
    return {
      title: `Five waves ${dir} complete; correction ${after.length ? "in progress" : "expected"}`, points, bias,
      trigger: after.length >= 2 ? after[1].p : ext, invalidation: p[5], targets: [r(0.382), r(0.618)],
      note: `A normal correction retraces 38-62% of the whole move. A move beyond ${p[5].toFixed(2)} means the fifth wave is still extending.`,
    };
  }
  const w1 = (p[1] - p[0]) * s;
  if (end === 1) return null;
  if (end === 2) {
    if ((price - p[2]) * s < 0) return null;
    return { title: `Waves 1-2 done ${dir}; wave 3 possible`, points, bias: dir, trigger: p[1], invalidation: p[2], targets: [f(p[2] + s * w1), f(p[2] + s * 1.618 * w1)], note: "Wave 3 is confirmed only beyond the wave 1 end." };
  }
  if (end === 3) {
    const w3 = (p[3] - p[2]) * s;
    return { title: `Wave 3 ${dir} under way or just ended; wave 4 next`, points, bias: dir, trigger: p[3], invalidation: p[1], targets: [f(p[3] + s * 0.618 * w1), f(p[3] + s * w1)], note: `A wave 4 pullback would normally hold near ${f(p[3] - s * 0.382 * w3).toFixed(2)} and must not cross the wave 1 end.` };
  }
  if (end === 4) {
    if ((price - p[4]) * s < 0) return null;
    return { title: `Wave 4 done; wave 5 ${dir} possible`, points, bias: dir, trigger: p[3], invalidation: p[4], targets: [f(p[4] + s * 0.618 * w1), f(p[4] + s * w1)], note: "Wave 5 is often similar in size to wave 1." };
  }
  return null;
}
/** Rule-checked counts, preferred first. Only counts whose invalidation level still holds are returned. */
export function elliott(B: Bar[], thr: number): Count[] {
  const all = withLive(B, pivots(B, thr));
  const price = B[B.length - 1].c;
  const found: { c: Count; score: number }[] = [];
  for (let start = Math.max(0, all.length - 10); start < all.length - 2; start++) {
    for (const len of [6, 5, 4, 3]) {
      const q = all.slice(start, start + len);
      if (q.length < len) continue;
      const trailing = all.length - (start + len); // pivots after the last labelled wave
      if (len === 6 ? trailing > 3 : trailing > 0) continue;
      for (const s of [1, -1]) {
        if (!valid(q, s)) continue;
        // wave 0 should be the extreme of the structure it starts
        if (q.some(x => (x.p - q[0].p) * s < 0)) continue;
        const c = describe(q, s, all, price);
        if (!c) continue;
        const span = q[q.length - 1].i - q[0].i;
        const size = Math.abs(q[q.length - 1].p / q[0].p - 1);
        found.push({ c, score: size * 100 + span / 20 + len * 5 - trailing * 8 });
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  const out: Count[] = [];
  for (const f of found) if (!out.some(o => o.title === f.c.title)) { out.push(f.c); if (out.length === 2) break; }
  return out;
}
/** Mechanical wave-3 trigger used in the backtest. */
export function wave3Signals(B: Bar[]): { name: string; i: number; stop: number }[] {
  const P = pivots(B, 0.12), out: { name: string; i: number; stop: number }[] = [];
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
