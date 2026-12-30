import { Bar } from "./indicators";
import { flatKind, triangleKind, diagonalKind, tripleThree, truncated } from "./forms";
import { type Correction, correction } from "./correction";
// Elliott wave counts from published rules (Frost and Prechter's three rules, plus the usual guidelines).
// Rules decide whether a count exists. Guidelines only grade how well it fits, and are listed on the page.
export type Pivot = { t: "H" | "L"; i: number; p: number; seen: number };
export type Point = { i: number; p: number; label: string };
/** What stage the count is at. A name ending in "forming" or "started" means its last wave is still moving. */
export type Stage = "wave 2 forming" | "wave 3 possible" | "wave 3 started" | "wave 4 forming" | "wave 5 possible" | "wave 5 started" | "five waves done" | "diagonal done" | "three-part move" | "flat" | "triangle" | "double correction" | "triple correction" | "leading diagonal";
/** A guideline and whether the count meets it. */
export type Check = { ok: boolean; text: string };
export type Count = { stage: Stage; title: string; points: Point[]; invalidation: number; trigger: number; targets: number[]; bias: "up" | "down"; note: string; checks: Check[]; /** The A-B-C move after a finished five. */ correction?: Correction; /** Swing size that defined the waves, such as 0.12. */ swing: number };
/** Zigzag pivots, each stamped with the bar on which it became knowable. `size` is the smallest turn: one share of price, or one for each bar. */
export function pivots(B: Bar[], size: number | number[]): Pivot[] {
  const P: Pivot[] = []; let d = 1, ei = 0;
  for (let i = 1; i < B.length; i++) {
    const thr = typeof size === "number" ? size : size[i];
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
/** Smaller swings, used only when the standard size gives no count. */
export const DAILY_FINE = 0.08, WEEKLY_FINE = 0.15;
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
/** Waves within 1% of each other in length count as equal, so that a few paise cannot decide whether a count exists. */
const EQUAL = 0.99;
// Test a run of pivots as waves 0..k of an impulse in direction s (+1 up, -1 down).
export function valid(q: Pivot[], s: number): boolean {
  if (q[0].t !== (s === 1 ? "L" : "H")) return false;
  const v = q.map(x => x.p * s);
  if (v.length > 1 && !(v[1] > v[0])) return false;
  if (v.length > 2 && !(v[2] > v[0])) return false;
  if (v.length > 3 && !(v[3] > v[1])) return false;
  if (v.length > 4 && !(v[4] > v[1])) return false;
  if (v.length > 5) {
    if (!(v[5] > v[3])) return false;
    // Lengths as shares of price: in rupees, a wave higher up the chart looks longer than it is.
    const [w1, w3, w5] = [1, 3, 5].map(k => Math.abs(Math.log(q[k].p / q[k - 1].p)));
    if (w3 < w1 * EQUAL && w3 < w5 * EQUAL) return false;
  }
  return true;
}
/** Five overlapping, shrinking waves: the one five-wave form in which wave 4 may enter wave 1. */
export function diagonal(q: Pivot[], s: number): boolean {
  return diagonalKind(q.map(x => x.p * s), q.map(x => x.i)) === "contracting";
}
/** Whether the leg between two pivots splits into `n` smaller waves (5 for a trending leg, 3 for a correction) at some smaller swing size. */
export function splitsInto(n: 3 | 5, B: Bar[], a: Pivot, b: Pivot, thr: number): boolean {
  if (b.i - a.i < n) return false;
  // A five-wave leg also looks like three legs at a coarser size, so five takes precedence.
  if (n === 3 && splitsInto(5, B, a, b, thr)) return false;
  const s = b.p > a.p ? 1 : -1, leg = B.slice(a.i, b.i + 1);
  for (const part of [2, 3, 4, 6, 8]) {
    const inner = pivots(leg, thr / part).filter(x => x.i > 0 && x.i < leg.length - 1);
    // Zigzag pivots alternate, so a leg that starts at one extreme and ends at the other has an even number inside it.
    const q = [{ ...a, i: 0 }, ...inner, { ...b, i: leg.length - 1 }];
    if (q.length !== n + 1 || !q.every((x, k) => !k || x.t !== q[k - 1].t)) continue;
    if (n === 5 ? valid(q, s) || diagonal(q, s) : (q[3].p - q[1].p) * s > 0) return true;
  }
  return false;
}
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
/** Guidelines for a move labelled 0 to `q.length - 1`. Only finished waves are graded. */
function impulseChecks(B: Bar[], q: Pivot[], thr: number): Check[] {
  const w = q.slice(1).map((x, k) => Math.abs(x.p - q[k].p)), out: Check[] = [];
  const add = (ok: boolean, yes: string, no: string) => out.push({ ok, text: ok ? yes : no });
  const five = (k: number) => add(splitsInto(5, B, q[k - 1], q[k], thr), `Wave ${k} splits into five smaller waves.`, `Wave ${k} does not clearly split into five smaller waves.`);
  five(1);
  if (w[1]) {
    const r = w[1] / w[0];
    add(r >= 0.5, `Wave 2 gave back ${pct(r)} of wave 1 (usual: 50% to 79%).`, `Wave 2 gave back only ${pct(r)} of wave 1 (usual: 50% to 79%).`);
    add(splitsInto(3, B, q[1], q[2], thr), "Wave 2 splits into three smaller waves.", "Wave 2 does not clearly split into three smaller waves.");
  }
  if (w[2]) {
    add(w[2] > w[0], `Wave 3 is ${(w[2] / w[0]).toFixed(1)} times wave 1, so it is the stronger wave.`, `Wave 3 is only ${(w[2] / w[0]).toFixed(1)} times wave 1, although it is usually the strongest.`);
    five(3);
  }
  if (w[3]) {
    const r2 = w[1] / w[0], r4 = w[3] / w[2], t2 = q[2].i - q[1].i, t4 = q[4].i - q[3].i;
    add(r4 >= 0.2 && r4 <= 0.5, `Wave 4 gave back ${pct(r4)} of wave 3 (usual: 20% to 50%).`, `Wave 4 gave back ${pct(r4)} of wave 3, outside the usual 20% to 50%.`);
    const alt = Math.abs(r2 - r4) >= 0.15 || Math.max(t2, t4) >= 1.6 * Math.min(t2, t4);
    add(alt, "Waves 2 and 4 differ in depth or length, as they usually do.", "Waves 2 and 4 look alike, although they usually differ.");
  }
  if (w[4]) {
    const r = w[4] / w[0];
    add(r >= 0.6 && r <= 1.65, `Wave 5 is ${r.toFixed(1)} times wave 1 (usual: 0.6 to 1.6).`, `Wave 5 is ${r.toFixed(1)} times wave 1, outside the usual 0.6 to 1.6.`);
    five(5);
  }
  return out;
}
/** Guidelines for a finished A-B-C move. A zigzag starts with five smaller waves and a flat with three. */
function abcChecks(B: Bar[], q: Pivot[], thr: number, flat: boolean): Check[] {
  const [a, b, c] = q.slice(1).map((x, k) => Math.abs(x.p - q[k].p)), n = flat ? 3 : 5, word = flat ? "three" : "five";
  const splitA = splitsInto(n, B, q[0], q[1], thr), splitC = splitsInto(5, B, q[2], q[3], thr), r = c / a, even = r >= 0.6 && r <= 1.65;
  return [
    { ok: splitA, text: `Wave A ${splitA ? "splits" : "does not clearly split"} into ${word} smaller waves.` },
    { ok: splitC, text: `Wave C ${splitC ? "splits" : "does not clearly split"} into five smaller waves.` },
    { ok: even, text: `Wave C is ${r.toFixed(1)} times wave A${even ? "" : ", outside the usual 0.6 to 1.6"}${even ? " (usual: 0.6 to 1.6)" : ""}. Wave B gave back ${pct(b / a)} of wave A.` },
  ];
}
const floor = (x: number) => Math.max(x, 0.05);
/** `q` holds confirmed waves only; `live` is the leg still moving and is drawn with a question mark. */
function describe(B: Bar[], q: Pivot[], after: Pivot[], live: Pivot | null, thr: number): Omit<Count, "points" | "checks" | "swing"> & { labels: string[] } | null {
  const p = q.map(x => x.p), end = q.length - 1, s = q[0].t === "L" ? 1 : -1, up = s === 1, w1 = (p[1] - p[0]) * s;
  const dir = up ? "up" as const : "down" as const, opp = up ? "down" as const : "up" as const, at = (from: number, k: number) => floor(from + s * k * w1);
  const past = (x: number) => B.slice(q[end].seen).some(b => (b.c - x) * s > 0), nums = (n: number) => Array.from({ length: n }, (_, k) => String(k));
  if (end === 5) {
    const range = (p[5] - p[0]) * s, tail = [...after, ...(live ? [live] : [])], ext = tail.length ? tail.reduce((x, y) => (y.p - x) * s < 0 ? y.p : x, p[5]) : p[5];
    if (tail.length > 3 || (ext - p[0]) * s < 0 || tail.some(x => (x.p - p[5]) * s > 0)) return null;
    const c = correction(B, { start: q[0], four: q[4], five: q[5] }, thr) ?? undefined;
    return {
      stage: "five waves done", title: `Five waves ${dir} done; ${c?.stage === "done" ? "A-B-C correction may be complete" : "correction in progress"}`, bias: opp, labels: nums(6), correction: c,
      trigger: c?.a?.p ?? p[4], invalidation: p[5], targets: c?.targets.length ? c.targets.map(t => t.p) : [floor(p[5] - s * range * 0.382), floor(p[5] - s * range * 0.618)],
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
    if (!live || (live.p - p[2]) * s <= 0) return null;
    // Wave 4 may not enter wave 1. If it does, the three waves were a correction and not the start of a five-wave move.
    if ((live.p - p[1]) * s <= 0) return {
      stage: "three-part move", title: `Three-part ${up ? "rise" : "fall"} (A-B-C); more likely a correction than a new trend`, bias: opp, labels: ["0", "A", "B", "C"],
      trigger: p[2], invalidation: p[3], targets: [floor(p[3] - s * 0.618 * (p[3] - p[0]) * s), p[0]],
      note: `Price has moved back into the first leg, which rules out a normal five-wave ${up ? "rise" : "fall"}. This shape is called a zigzag.`,
    };
    return { stage: "wave 4 forming", title: `Wave 3 ${dir} done; wave 4 still forming`, bias: dir, labels: ["0", "1", "2", "3", "4?"], trigger: p[3], invalidation: p[1], targets: [at(p[3], 0.618), at(p[3], 1)], note: "Wave 4 must not cross the wave 1 end." };
  }
  const started = past(p[3]);
  // Wave 3 may not be the shortest, so when it is shorter than wave 1 it also caps wave 5.
  const wave5 = () => {
    // The cap is the price at which wave 5 would have gained the same share as wave 3.
    const limit = p[4] * (p[3] / p[2]), capped = Math.abs(Math.log(p[3] / p[2])) < Math.abs(Math.log(p[1] / p[0])) * EQUAL, room = capped ? ((limit - p[4]) * s) / w1 : Infinity, t = [Math.min(0.618, room), Math.min(1, room)];
    return { targets: [at(p[4], t[0]), at(p[4], t[1])], note: capped ? `Wave 3 is shorter than wave 1, so wave 5 must stay shorter than wave 3. A move beyond ${at(p[4], room).toFixed(2)} would break this count.` : "Wave 5 is often similar in size to wave 1." };
  };
  return {
    stage: started ? "wave 5 started" : "wave 5 possible", title: started ? `Wave 5 ${dir} under way` : `Wave 4 done; wave 5 ${dir} possible`, bias: dir, labels: started && live ? [...nums(5), "5?"] : nums(5),
    trigger: p[3], invalidation: p[4], ...wave5(),
  };
}
/** Shapes that are not a plain 1-2-3-4-5 or zigzag. `q` ends at the last confirmed pivot. */
function other(B: Bar[], q: Pivot[], thr: number): Omit<Count, "swing">[] {
  const p = q.map(x => x.p), s = q[0].t === "L" ? 1 : -1, up = s === 1, opp = up ? "down" as const : "up" as const, v = p.map(x => x * s);
  const pts = (labels: string[]) => q.map((x, k) => ({ i: x.i, p: x.p, label: labels[k] })), back = (from: number, d: number) => floor(from - s * d), out: Omit<Count, "swing">[] = [];
  if (q.length === 4) {
    const a = v[1] - v[0], r = (v[1] - v[2]) / a, kind = flatKind(v), three = [0, 2].map(k => splitsInto(3, B, q[k], q[k + 1], thr));
    if (a > 0 && r >= 0.236 && r < 0.9 && v[3] > v[1] && three.every(Boolean)) out.push({
      stage: "double correction", title: `Double correction (W-X-Y) done; ${opp} move expected`, bias: opp, points: pts(["0", "W", "X", "Y"]), trigger: p[2], invalidation: p[3], targets: [back(p[3], 0.382 * (v[3] - v[0])), back(p[3], 0.618 * (v[3] - v[0]))],
      note: `Both legs split into three, so this is two corrections joined by wave X, not the start of a five-wave ${up ? "rise" : "fall"}. A third correction (Z) can still follow.`,
      checks: three.map((ok, k) => ({ ok, text: `Wave ${"WY"[k]} splits into three smaller waves.` })),
    });
    if (kind) {
      out.push({
        stage: "flat", title: `Sideways correction (${kind} flat) done; ${opp} move expected`, bias: opp, points: pts(["0", "A", "B", "C"]), trigger: p[2], invalidation: p[3], targets: [back(p[2], 0.382 * a), back(p[2], 0.618 * a)],
        note: `Wave B gave back ${pct(r)} of wave A, which makes this a flat. After a flat, the earlier ${up ? "fall" : "rise"} usually resumes.`, checks: abcChecks(B, q, thr, true),
      });
    }
  }
  if (q.length === 6) {
    const wedge = diagonalKind(v, q.map(x => x.i));
    if (wedge) out.push({
      stage: "diagonal done", title: `${wedge === "expanding" ? "Expanding" : "Ending"} diagonal ${up ? "up" : "down"} done; reversal expected`, bias: opp, points: pts(["0", "1", "2", "3", "4", "5"]), trigger: p[4], invalidation: p[5], targets: [back(p[5], 0.618 * (v[5] - v[0])), p[0]],
      note: `Five overlapping waves, each push ${wedge === "expanding" ? "larger" : "smaller"} than the last. ${wedge === "expanding" ? "This form is rare. " : ""}At the end of a trend, price often returns to where the diagonal began. At the start of a new trend it is a leading diagonal, and only a normal wave 2 pullback follows.`,
      checks: [1, 3, 5].map(k => { const ok = splitsInto(3, B, q[k - 1], q[k], thr); return { ok, text: `Wave ${k} ${ok ? "splits" : "does not clearly split"} into three smaller waves.` }; }),
    });
    if (truncated(v) && splitsInto(5, B, q[2], q[3], thr)) out.push({
      stage: "five waves done", title: `Five waves ${up ? "up" : "down"} done with a truncated fifth; correction expected`, bias: opp, points: pts(["0", "1", "2", "3", "4", "5"]), trigger: p[4], invalidation: p[3], targets: [back(p[3], 0.382 * (v[3] - v[0])), back(p[3], 0.618 * (v[3] - v[0]))],
      note: "Wave 5 stopped short of the wave 3 end. This is rare, follows a very strong wave 3, and warns of a sharp reversal.", checks: impulseChecks(B, q, thr),
    });
    if (tripleThree(v, q.map(x => x.i))) {
      const three = [0, 2, 4].map(k => splitsInto(3, B, q[k], q[k + 1], thr));
      if (three.filter(Boolean).length >= 2) out.push({
        stage: "triple correction", title: `Triple correction (W-X-Y-X-Z) done; ${opp} move expected`, bias: opp, points: pts(["0", "W", "X", "Y", "X", "Z"]), trigger: p[4], invalidation: p[5], targets: [back(p[5], 0.382 * (v[5] - v[0])), back(p[5], 0.618 * (v[5] - v[0]))],
        note: "Three corrections joined by two X waves. This is rare, and it is the longest form a correction can take.", checks: three.map((ok, k) => ({ ok, text: `Wave ${"WYZ"[k]} ${ok ? "splits" : "does not clearly split"} into three smaller waves.` })),
      });
    }
    const tri = triangleKind(v, up);
    const w = [1, 2, 3, 4, 5].map(k => Math.abs(v[k] - v[k - 1]));
    if (tri) {
      const ratios = [w[2] / w[0], w[3] / w[1], w[4] / w[2]], grow = tri === "expanding", near = ratios.filter(x => grow ? x >= 1.2 && x <= 2 : x >= 0.5 && x <= 0.8).length, h = Math.max(w[0], w[1]);
      out.push({
        stage: "triangle", title: `${tri[0].toUpperCase() + tri.slice(1)} triangle (A-B-C-D-E) done; ${opp} move expected`, bias: opp, points: pts(["0", "A", "B", "C", "D", "E"]), trigger: p[4], invalidation: p[5], targets: [back(p[4], 0.618 * h), back(p[4], h)],
        note: `Five ${grow ? "growing" : "shrinking"}, overlapping swings.${grow ? " This form is rare." : ""} A triangle usually comes just before the last move of a trend, so the move that follows is often short and quick.`,
        checks: [{ ok: near >= 2, text: `${near} of 3 legs are ${grow ? "120% to 200% of the leg two before (usual: about 162%)" : "50% to 80% of the leg two before (usual: about 62%)"}.` },
          ...[1, 3].map(k => { const ok = splitsInto(3, B, q[k - 1], q[k], thr); return { ok, text: `Wave ${"ABCDE"[k - 1]} ${ok ? "splits" : "does not clearly split"} into three smaller waves.` }; })],
      });
    }
  }
  if (q.length === 7) {
    const wedge = diagonalKind(v.slice(0, 6), q.slice(0, 6).map(x => x.i)), r = (v[5] - v[6]) / (v[5] - v[0]), dir = up ? "up" as const : "down" as const;
    if (wedge && r >= RETRACE[0] && r <= RETRACE[1]) out.push({
      stage: "leading diagonal", title: `Leading diagonal ${dir} and wave 2 done; wave 3 possible`, bias: dir, points: pts(["0", "i", "ii", "iii", "iv", "1", "2"]), trigger: p[5], invalidation: p[6], targets: [1, 1.618].map(k => floor(p[6] + s * k * (v[5] - v[0]))),
      note: `Five overlapping waves at the start of a move, then a pullback of ${pct(r)}. A leading diagonal is wave 1 of a new trend, and is less common than a normal five.`,
      checks: [1, 3, 5].map(k => { const ok = splitsInto(3, B, q[k - 1], q[k], thr) || splitsInto(5, B, q[k - 1], q[k], thr); return { ok, text: `Wave ${["", "i", "", "iii", "", "v"][k]} ${ok ? "splits" : "does not clearly split"} into three or five smaller waves.` }; }),
    });
  }
  return out;
}
/** Counts that pass the rules, preferred first. A wave is called done only after price has turned by `thr` from its end. */
export function elliott(B: Bar[], thr: number): Count[] {
  const P = pivots(B, thr), live = liveLeg(B, P), found: { c: Count; score: number }[] = [];
  const intact = (from: number, c: Pick<Count, "bias" | "invalidation">) => !B.slice(from + 1).some(b => c.bias === "up" ? b.l < c.invalidation : b.h > c.invalidation);
  const keep = (c: Count, q: Pivot[], after: number) => {
    const size = Math.abs(q[q.length - 1].p / q[0].p - 1), span = q[q.length - 1].i - q[0].i, fit = c.checks.length ? c.checks.filter(x => x.ok).length / c.checks.length : 0;
    found.push({ c, score: size * 100 + span / 20 + q.length * 5 - after * 8 + fit * 20 });
  };
  for (let start = Math.max(0, P.length - 9); start < P.length - 1; start++) {
    const s = P[start].t === "L" ? 1 : -1;
    if (!majorStart(B, P[start])) continue;
    for (const len of [4, 6, 7]) {
      const q = P.slice(start); if (q.length !== len) continue;
      for (const c of other(B, q, thr)) if (intact(q[len - 1].i, c)) keep({ ...c, swing: thr }, q, 0);
    }
    for (let len = 2; len <= 6 && start + len <= P.length; len++) {
      const q = P.slice(start, start + len), after = P.slice(start + len);
      if (!valid(q, s) || q.some(x => (x.p - q[0].p) * s < 0)) continue;
      if (len > 2) { const r = retrace(q); if (r < RETRACE[0] || r > RETRACE[1]) continue; }
      const d = describe(B, q, after, live, thr); if (!d) continue;
      const { labels, ...c } = d;
      // Bars since the last confirmed wave may not have broken the cancel level.
      if (!intact(q[len - 1].i, c)) continue;
      const points = [...q, ...after, ...(live ? [live] : [])].slice(0, labels.length).map((x, k) => ({ i: x.i, p: x.p, label: labels[k] }));
      if (c.correction) points.push(...[c.correction.a, c.correction.b, c.correction.c?.i === c.correction.b?.i ? null : c.correction.c].filter(x => x != null));
      const checks = c.stage === "three-part move" ? abcChecks(B, q, thr, false) : impulseChecks(B, q, thr);
      keep({ ...c, points, checks, swing: thr }, q, after.length);
    }
  }
  found.sort((a, b) => b.score - a.score);
  const best = found[0]?.c, rest = found.map(f => f.c).filter(c => c.title !== best?.title);
  // A finished wave 2 is always shown, if only as the alternative, so that the page never hides a stock on the wave 3 list.
  const second = rest.find(c => c.stage === "wave 3 possible" || c.stage === "wave 3 started") ?? rest[0];
  return [best, second].filter(c => c != null);
}
/** The counts for one chart: the standard swing size first, then smaller swings if nothing qualifies. */
export function readWaves(B: Bar[], sizes: readonly number[]): Count[] {
  for (const s of sizes) { const c = elliott(B, s); if (c.length) return c; }
  return [];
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
