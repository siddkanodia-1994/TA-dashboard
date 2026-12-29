// Tests the levels shown for the A-B-C correction after five waves: how often price reached each one before it passed the end of wave 5,
// against random days in the same stock with the same distances. Each correction counts once per level, on the first tested day it was seen.
// Run: npx tsx research/corrections.ts <folder of Yahoo chart JSON files>. Writes lib/record.json "corrections".
import type { Bar } from "../lib/engine/indicators";
import { bigCorrection, CORRECTION_SWINGS } from "../lib/engine/correction";
import { bigAt, stories, share, save, type Tf } from "./common";

/** wait: bars followed, about a year. */
const SETUP = { daily: { first: 300, step: 25, wait: 250 }, weekly: { first: 80, step: 5, wait: 52 } } as const;
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** True if price meets `goal` before `stop`, null if it meets neither. If one bar touches both, the stop counts. */
function race(X: Bar[], t: number, wait: number, goal: number, stop: number): boolean | null {
  const down = goal < stop;
  for (let j = t + 1; j <= t + wait; j++) {
    if (down ? X[j].h > stop : X[j].l < stop) return false;
    if (down ? X[j].l <= goal : X[j].h >= goal) return true;
  }
  return null;
}
let count = 0; const out: Record<Tf, Record<string, { n: number; hits: number[]; random: number[] }>> = { daily: {}, weekly: {} };
for (const story of stories(process.argv[2])) {
  count++;
  for (const tf of ["daily", "weekly"] as const) {
    const X = tf === "daily" ? story.D : story.W, { first, step, wait } = SETUP[tf], seen = new Set<string>();
    for (let t = first; t + wait < X.length; t += step) {
      const { past, big } = bigAt(story, tf, t);
      const c = big && bigCorrection(big, past, CORRECTION_SWINGS[tf])?.c; if (!c || (c.stage !== "A" && c.stage !== "C")) continue;
      const price = X[t].c, levels = c.stage === "A" ? c.zone.map((p, k) => [`zone ${[0.382, 0.618][k]}`, p] as const) : c.targets.map(x => [`C ${x.k}`, x.p] as const);
      for (const [name, goal] of levels) {
        // Already reached, or too far below the price to be shown.
        const id = `${name}|${past[c.from.i].d}`; if (seen.has(id) || (goal - price) * (c.dir === "up" ? 1 : -1) <= 0 || goal < price * 0.4) continue;
        seen.add(id);
        const x = (out[tf][`${name}|${c.dir}`] ??= { n: 0, hits: [], random: [] }), won = race(X, t, wait, goal, c.from.p); x.n++;
        if (won == null) continue;
        x.hits.push(+won);
        for (let k = 0; k < 5; k++) {
          const i = first + Math.floor(rnd() * (X.length - first - wait)), f = X[i].c / price, r = race(X, i, wait, goal * f, c.from.p * f);
          if (r != null) x.random.push(+r);
        }
      }
    }
  }
}
const finish = (t: (typeof out)[Tf]) => Object.fromEntries(Object.entries(t).sort().map(([k, x]) => [k, { n: x.n, decided: x.hits.length, reached: share(x.hits), random: share(x.random) }]));
const result = { stocks: count, daily: finish(out.daily), weekly: finish(out.weekly) };
save("corrections", result); console.log(JSON.stringify(result, null, 1));
