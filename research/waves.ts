// Tests the Elliott counts the dashboard shows: how often price reached the confirmation level before the cancel level,
// against the odds a random walk would have from the same distances.
// Run: npx tsx research/waves.ts <folder of Yahoo chart JSON files>. Writes lib/record.json "waves".
import type { Bar } from "../lib/engine/indicators";
import { readWaves, DAILY_SWING, DAILY_FINE, WEEKLY_SWING, WEEKLY_FINE } from "../lib/engine/elliott";
import { bigAt, save, stories } from "./common";

const dir = process.argv[2]; if (!dir) throw new Error("Give the data folder");
type Tally = { n: number; hit: number; decided: number; chance: number };
const tally: Record<"daily" | "weekly", Record<string, Tally>> = { daily: {}, weekly: {} };
const large: typeof tally = { daily: {}, weekly: {} };
/** The largest move read as waves (1) to (3): a new extreme before the wave (1) end. */
const running: typeof tally = { daily: {}, weekly: {} };
/** Which level price meets first within `wait` bars. */
function follow(into: Record<string, Tally>, key: string, X: Bar[], t: number, wait: number, up: boolean, confirm: number, cancel: number) {
  const price = X[t].c, risk = Math.abs(price - cancel), room = (confirm - price) * (up ? 1 : -1);
  if (room <= 0) return; // already past the confirmation level
  const x = (into[key] ??= { n: 0, hit: 0, decided: 0, chance: 0 }); x.n++;
  for (let j = t + 1; j <= t + wait; j++) {
    // If one bar touches both levels, the cancel level counts.
    const lost = up ? X[j].l < cancel : X[j].h > cancel, won = up ? X[j].h > confirm : X[j].l < confirm;
    if (!lost && !won) continue;
    x.decided++; x.chance += risk / (risk + room); if (!lost) x.hit++;
    return;
  }
}
let stocks = 0; const fits: Record<string, number> = {};
for (const s of stories(dir, 360)) {
  stocks++;
  for (const tf of ["daily", "weekly"] as const) {
    const X = tf === "daily" ? s.D : s.W, sizes = tf === "daily" ? [DAILY_SWING, DAILY_FINE] : [WEEKLY_SWING, WEEKLY_FINE];
    const [first, step, wait] = tf === "daily" ? [300, 25, 60] : [80, 5, 26];
    for (let t = first; t < X.length - 2 * wait; t += step) {
      // The daily count is the one the page shows, fitted inside the weekly count known on that day.
      const { big: b, nested } = bigAt(s, tf, t); if (nested) fits[nested.fit] = (fits[nested.fit] ?? 0) + 1;
      if (b?.confirm != null && b.stage !== "wave 3") follow(large[tf], `${b.stage}|${b.dir}`, X, t, 2 * wait, b.dir === "up", b.confirm, b.invalid);
      if (b?.stage === "wave 3" && b.trend) follow(running[tf], b.dir, X, t, 2 * wait, b.dir === "up", b.best, b.one!.p);
    }
    for (let t = first; t < X.length - wait; t += step) {
      const c = readWaves(X.slice(Math.max(0, t - 600), t + 1), sizes)[0]; if (!c) continue;
      follow(tally[tf], `${c.stage}|${c.bias}`, X, t, wait, c.bias === "up", c.trigger, c.invalidation);
    }
  }
}
const finish = (t: Record<string, Tally>) => Object.fromEntries(Object.entries(t).sort().map(([k, x]) => [k, { n: x.n, decided: x.decided, reached: Math.round((100 * x.hit) / x.decided), chance: Math.round((100 * x.chance) / x.decided) }]));
const waves = { stocks, daily: finish(tally.daily), weekly: finish(tally.weekly), big: { daily: finish(large.daily), weekly: finish(large.weekly) }, running: { daily: finish(running.daily), weekly: finish(running.weekly) } };
save("waves", waves);
console.log(stocks, fits, waves.big, waves.running);
