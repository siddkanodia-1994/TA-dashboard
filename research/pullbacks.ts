// Tests the levels shown for the wave (2) and wave (4) pullbacks of the bigger picture, and the wave (5) targets, against random days in the same stock with the same distances.
// "wave 2" and "wave 4": price reaches the near edge of the usual zone before it passes the end of the wave before. "... turn": once there, it passes that end before the limit.
// "wave 5 by ...": price reaches the first wave (5) target still ahead before the count fails, by what the target is measured from.
// Each pullback counts once, on the first tested day it was seen. Run: npx tsx research/pullbacks.ts <folder of Yahoo chart JSON files> [daily or weekly, to run the two at the same time]. Writes lib/record.json "pullbacks".
import { type Bar, weekly } from "../lib/engine/indicators";
import { bigPicture, BIG_WINDOW, BIG_LEAST } from "../lib/engine/bigpicture";
import { bigPullback } from "../lib/engine/pullback";
import { WEEKLY_SWING } from "../lib/engine/elliott";
import { dailyReading } from "../lib/engine/nesting";
import { adjust } from "../lib/data";
import { stocks, share, save, recorded, type Tf } from "./common";

/** wait: bars followed, about a year. */
const SETUP = { daily: { first: 300, step: 25, wait: 250 }, weekly: { first: 80, step: 5, wait: 52 } } as const;
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** Bar on which price meets `goal`, -1 if it meets `stop` first, null if it meets neither. If one bar touches both, the stop counts. */
function race(X: Bar[], t: number, wait: number, goal: number, stop: number): number | null {
  const down = goal < stop;
  for (let j = t + 1; j <= Math.min(t + wait, X.length - 1); j++) {
    if (down ? X[j].h > stop : X[j].l < stop) return -1;
    if (down ? X[j].l <= goal : X[j].h >= goal) return j;
  }
  return null;
}
const frames = (["daily", "weekly"] as const).filter(x => !process.argv[3] || x === process.argv[3]);
const all = stocks(process.argv[2]), out: Record<Tf, Record<string, { n: number; hits: number[]; random: number[] }>> = { daily: {}, weekly: {} };
for (const D of all) {
  adjust(D);
  for (const tf of frames) {
    const X = tf === "daily" ? D : weekly(D), { first, step, wait } = SETUP[tf], seen = new Set<string>();
    /** `price` is where the race starts, at bar `t`. Returns the bar that met the goal. */
    const test = (key: string, t: number, price: number, goal: number, stop: number) => {
      const x = (out[tf][key] ??= { n: 0, hits: [], random: [] }), won = race(X, t, wait, goal, stop); x.n++; if (won == null) return null;
      x.hits.push(+(won > 0));
      for (let k = 0; k < 5; k++) {
        const i = first + Math.floor(rnd() * (X.length - first - wait)), f = X[i].c / price, r = race(X, i, wait, goal * f, stop * f);
        if (r != null) x.random.push(+(r > 0));
      }
      return won > 0 ? won : null;
    };
    for (let t = first; t + wait < X.length; t += step) {
      const past = X.slice(0, t + 1), b = tf === "daily" ? dailyReading(past).daily.big : bigPicture(past, WEEKLY_SWING, BIG_WINDOW.weekly, BIG_LEAST.weekly); if (!b) continue;
      const price = X[t].c, z = bigPullback(b, past), id = z && `${z.wave}|${X[z.from.i].d}`;
      if (z && !seen.has(id!) && z.state === "ahead" && z.zone[0] >= price * 0.4) {
        seen.add(id!);
        const at = test(`wave ${z.wave}|${z.dir}`, t, price, z.zone[0], z.from.p);
        if (at) test(`wave ${z.wave} turn|${z.dir}`, at, z.zone[0], z.from.p, z.limit);
      }
      if (b.stage === "wave 4" || b.stage === "wave 5 possible") {
        const s = b.dir === "up" ? 1 : -1, goal = b.targets.find(x => (x - b.best) * s > 0 && x >= price * 0.4), key = `5|${X[b.three!.i].d}`;
        if (goal && !seen.has(key)) { seen.add(key); test(`wave 5 by ${b.by}|${b.dir}`, t, price, goal, b.invalid); }
      }
    }
  }
}
const finish = (t: (typeof out)[Tf]) => Object.fromEntries(Object.entries(t).sort().map(([k, x]) => [k, { n: x.n, decided: x.hits.length, reached: share(x.hits), random: share(x.random) }]));
const result = { ...recorded("pullbacks"), stocks: all.length, ...Object.fromEntries(frames.map(tf => [tf, finish(out[tf])])) };
save("pullbacks", result); console.log(JSON.stringify(result, null, 1));
