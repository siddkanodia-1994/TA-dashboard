// Shared by the .ts backtests: loading prices, which days may be tested, and the two benchmarks.
import fs from "node:fs";
import { Bar, weekly } from "../lib/engine/indicators";
import { follow } from "../lib/engine/shapes";
import { type Big, bigPicture, BIG_LEAST, BIG_WINDOW } from "../lib/engine/bigpicture";
import { WEEKLY_SWING } from "../lib/engine/elliott";
import { dailyReading, type Nested } from "../lib/engine/nesting";
import { eras, tenYears, toBars } from "../lib/data";
import universe from "../lib/universe.json";
const RECORD = new URL("../lib/record.json", import.meta.url);
/** ahead: bars followed after a signal. jump: a one-bar move this large makes the bars around it unusable. first: bars of history before the first signal. */
export const FRAMES = { daily: { ahead: 60, jump: 0.35, first: 210 }, weekly: { ahead: 26, jump: 0.45, first: 60 } } as const;
export type Tf = keyof typeof FRAMES;
/** The owner's rule: every past record covers all NSE and BSE companies above this market cap, in Rs crore. */
export const MIN_CAP = 500;
/** Price files of those companies. */
export function files(dir: string): string[] {
  const keep = new Set((universe.companies as [string, string, number, string][]).filter(c => c[2] >= MIN_CAP).map(c => `${c[0]}.json`));
  return fs.readdirSync(dir).filter(f => keep.has(f)).sort();
}
/** The last ten years of each stock, unadjusted. The price files hold the full history. */
export function stocks(dir: string): Bar[][] {
  if (!dir) throw new Error("Give the data folder");
  const out: Bar[][] = [];
  for (const file of files(dir)) {
    let r: any; try { r = JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")).chart.result[0]; } catch { continue; }
    const all = toBars(r), B = all.slice(tenYears(all));
    if (B.length > 300) out.push(B);
  }
  return out;
}
/** What the bigger Elliott counts read. `D` and `W` are the last ten years, adjusted, and `full` holds every usable week, of which `W` is the end. */
export type Story = { D: Bar[]; W: Bar[]; full: Bar[]; /** Usable days before `D`. */ older: Bar[] };
export function* stories(dir: string, least = 300): Generator<Story> {
  if (!dir) throw new Error("Give the data folder");
  for (const file of files(dir)) {
    let r: any; try { r = JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")).chart.result[0]; } catch { continue; }
    const { older, bars: D } = eras(toBars(r)); if (D.length > least) yield { D, W: weekly(D), full: weekly([...older, ...D]), older };
  }
}
/** The bigger count the page would have shown at the close of bar `t` of the last ten years, and the bars it was read from. */
export function bigAt({ D, W, full }: Story, tf: Tf, t: number): { past: Bar[]; big: Big | null; nested: Nested | null } {
  if (tf === "weekly") { const past = full.slice(0, full.length - W.length + t + 1); return { past, big: bigPicture(past, WEEKLY_SWING, BIG_WINDOW.weekly, BIG_LEAST.weekly), nested: null }; }
  // Finished weeks, then the days of the week that bar is in.
  const past = D.slice(0, t + 1), week = weekly(past.slice(-7)).at(-1)!, first = past.findIndex((b, i) => i > t - 7 && b.d >= week.d);
  const weeks = [...full.slice(0, full.findIndex(w => w.d === week.d)), ...weekly(past.slice(first))], nested = dailyReading(past, weeks).daily;
  return { past, big: nested.big, nested };
}
export const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
export const round = (x: number, d = 0) => +x.toFixed(d);
export const share = (a: number[]) => round(100 * mean(a));
type Plan = { side: "up" | "down"; stop: number; targets: [number, number] };
export function study(all: Bar[][], tf: Tf) {
  const { ahead: H, jump, first } = FRAMES[tf], bars = (tf === "daily" ? all : all.map(weekly)).filter(B => B.length > first + H + 2);
  const bad = bars.map(B => { const b = [0]; for (let i = 1; i < B.length; i++) b[i] = b[i - 1] + (Math.abs(B[i].c / B[i - 1].c - 1) > jump ? 1 : 0); return b; });
  /** `back` is how far before the signal a large jump still spoils it. */
  const usable = (k: number, i: number, back = 30) => i >= first && i + H + 1 < bars[k].length && bad[k][i + H] === bad[k][Math.max(i - back, 0)];
  const move = (k: number, i: number) => bars[k][i + H].c / bars[k][i + 1].o - 1, day: Record<string, [number, number]> = {};
  bars.forEach((B, k) => { for (let i = first; i + H + 1 < B.length; i++) if (usable(k, i)) { const d = (day[B[i].d] ??= [0, 0]); d[0] += move(k, i); d[1]++; } });
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  /** Up to five random usable days in the same stock. */
  const days = (k: number) => {
    const out: number[] = [];
    for (let t = 0; t < 50 && out.length < 5; t++) { const i = first + Math.floor(rnd() * (bars[k].length - first - H - 2)); if (usable(k, i)) out.push(i); }
    return out;
  };
  return {
    bars, usable, days, asOf: Object.keys(day).sort().at(-1),
    /** Benchmark 1: the same percentage stop and targets from five random bars in the same stock. */
    random(k: number, at: number, p: Plan): number[][] {
      const B = bars[k];
      return days(k).map(i => {
        const f = B[i].c / B[at].c, h = follow(B, { at: i, side: p.side, stop: p.stop * f, targets: [p.targets[0] * f, p.targets[1] * f] }, i + H);
        return [+h.hit1, +h.hit2];
      });
    },
    /** Benchmark 2: the move over the next bars minus the average stock from the same date. The standard error is clustered by quarter, because the windows overlap. */
    excess(c: [number, number][]) {
      const x = c.map(([k, i]) => { const d = day[bars[k][i].d]; return 100 * (move(k, i) - d[0] / d[1]); }), m = mean(x), by: Record<string, number> = {};
      c.forEach(([k, i], z) => { const d = bars[k][i].d, q = d.slice(0, 4) + Math.floor((+d.slice(5, 7) - 1) / 3); by[q] = (by[q] ?? 0) + x[z] - m; });
      return { excess: round(m, 1), se: round(Math.sqrt(Object.values(by).reduce((s, v) => s + v * v, 0)) / x.length, 2) };
    },
  };
}
export function save(key: string, value: unknown) {
  const record = JSON.parse(fs.readFileSync(RECORD, "utf8")); record[key] = value;
  fs.writeFileSync(RECORD, JSON.stringify(record, null, 1) + "\n");
}
/** A section of record.json as it is now, for scripts that write one timeframe at a time. */
export const recorded = (key: string) => JSON.parse(fs.readFileSync(RECORD, "utf8"))[key] ?? {};
