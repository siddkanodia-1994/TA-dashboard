// Backtests the summary card's levels with the page's own engine and writes them to "card" in lib/record.json.
// The rules were fixed before the first run and nothing is fitted, so the three periods and the year-by-year table show how stable the results are.
//   Support test: price comes down to the zone from above. Held: a close one ATR above the zone comes before a close below it. The rest are undecided when the window ends.
//   Breakout test: price comes up to the zone from below. Rejected: a close one ATR below it comes before a confirmed breakout.
//   Targets: bought at the next open after a confirmed breakout. Out at target 1, at the open after a close below the zone, or at the end of the window.
// Each is compared with the same distances from random days in the same history. Costs are 0.3% a round trip, and 1.3% where under Rs 1 crore a day is traded.
// Usage: npx tsx research/card.ts <folder of Yahoo files from universe.py> <folder of index and ETF files, "^" written as %5E>
import { fork } from "node:child_process";
import fs from "node:fs";
import { type Bar, atrSeries, monthly, sma, weekly } from "../lib/engine/indicators";
import { reading, runner, SETTINGS, strength, type Tf } from "../lib/engine/card";
import { patternHeights } from "../lib/card";
import { eras, toBars } from "../lib/data";
import { files, mean, round, save, share } from "./common";

/** Candles before the first test, the window for a support or breakout test, and the window for targets: 60 sessions, and the same time in weeks and months. */
const FIRST: Record<Tf, number> = { daily: 210, weekly: 60, monthly: 30 }, LOOK: Record<Tf, number> = { daily: 20, weekly: 10, monthly: 6 }, TFS: Tf[] = ["daily", "weekly", "monthly"];
/** A one-candle move this large is treated as a feed error, so the trade is left out. */
const JUMP: Record<Tf, number> = { daily: 0.35, weekly: 0.45, monthly: 0.8 };
const SHARDS = 4, [, , dir, extra, shard, outFile] = process.argv;
type Group = "stock" | "index" | "ETF";
type Base = { d: string; tf: Tf; g: Group; thin: boolean };
type Test = Base & { kind: "s1" | "s2"; cls: string; out: 1 | 0 | -1; deep: number; time: number; best: number; ref: number[] };
type Wall = Base & { kind: "wall"; out: 1 | 0 | -1; ok: number; failed: number; ref: number[] };
type Trade = Base & { kind: "trade"; h1: number; h2: number | null; t1: number; t2: number; mae: number; mfe: number; ret: number; m1: string; close: number; ref: [number, number | null, number][] };
type Row = Test | Wall | Trade;

function* histories(part: number): Generator<{ B: Bar[]; g: Group }> {
  const list: [string, Group][] = [...files(dir).map(f => [`${dir}/${f}`, "stock"] as [string, Group]), ...fs.readdirSync(extra).sort().map(f => [`${extra}/${f}`, f.startsWith("%5E") ? "index" : "ETF"] as [string, Group])];
  for (const [k, [path, g]] of list.entries()) {
    if (k % SHARDS !== part) continue; let r: any; try { r = JSON.parse(fs.readFileSync(path, "utf8")).chart.result[0]; } catch { continue; }
    const { bars } = eras(toBars(r, g === "index")); if (bars.length > 300) yield { B: bars, g };
  }
}
function measure(part: number, out: (r: Row) => void) {
  let seed = 7 + part; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const { B: D, g } of histories(part)) for (const tf of TFS) {
    const B = tf === "daily" ? D : tf === "weekly" ? weekly(D) : monthly(D).slice(0, -1), n = B.length, first = FIRST[tf], s = SETTINGS[tf], look = LOOK[tf], H = s.horizon; if (n < first + 10) continue;
    const atr = atrSeries(B), value = sma(B.map(b => b.c * b.v), 20), perDay = { daily: 1, weekly: 5, monthly: 21 }[tf], days = Array.from({ length: 5 }, () => first + Math.floor(rnd() * (n - first - 1)));
    const base = (i: number): Base => ({ d: B[i].d, tf, g, thin: g !== "index" && value[i] / perDay < 1e7 });
    /** From the first touch at bar i: held (1), broken (0) or undecided (-1). Null when the data ends too soon. */
    const hold = (i: number, lo: number, hi: number) => {
      let deep = 0, best = 0;
      for (let j = i; j <= i + look; j++) {
        if (j >= n) return null; deep = Math.max(deep, (hi - B[j].l) / atr[i]); best = Math.max(best, (B[j].h - hi) / atr[i]);
        if (B[j].c < lo) return { out: 0 as const, deep, best, time: j - i }; if (B[j].c >= hi + atr[i]) return { out: 1 as const, deep, best, time: j - i };
      }
      return { out: -1 as const, deep, best, time: look };
    };
    const reject = (i: number, lo: number, hi: number) => { // the same confirmation rules, for a zone put at any price
      let wait = false;
      for (let j = i; j <= i + look; j++) {
        if (j >= n) return null; if (B[j].c <= lo - atr[i]) return { out: 1 as const, at: j };
        const v = value[j] ? B[j].v / (B.slice(Math.max(0, j - 20), j).reduce((x, b) => x + b.v, 0) / 20) : 0;
        if ((wait && B[j].c > hi) || (B[j].c >= hi + s.strong * atr[j] && v >= s.volume)) return { out: 0 as const, at: j }; wait = B[j].c > hi + s.buffer * atr[j];
      }
      return { out: -1 as const, at: i + look };
    };
    /** The same zone, moved to the price of a random day, from the first time price touches it within the window. */
    const elsewhere = (p: number, lo: number, hi: number, below: boolean) => days.flatMap(q => {
      const f = B[q].c / B[p].c; for (let j = q + 1; j <= q + look && j < n; j++) if (below ? B[j].l <= hi * f : B[j].h >= lo * f) return [[j, lo * f, hi * f] as [number, number, number]]; return [];
    });
    const deal = (i: number, stop: number, t1: number, t2: number | null, cost: number) => {
      if (i + H + 1 >= n) return null; const e = B[i + 1].o; let h1 = 0, h2 = 0, when1 = 0, when2 = 0, low = e, high = e, x: number | null = null;
      for (let j = i + 1; j <= i + H; j++) {
        if (Math.abs(B[j].c / B[j - 1].c - 1) > JUMP[tf]) return null; low = Math.min(low, B[j].l); high = Math.max(high, B[j].h);
        if (!h1 && B[j].h >= t1) { h1 = 1; when1 = j - i; x ??= Math.max(B[j].o, t1); } if (t2 != null && !h2 && B[j].h >= t2) { h2 = 1; when2 = j - i; }
        if (B[j].c < stop) { x ??= B[j + 1].o; break; }
      }
      return { h1, h2: t2 == null ? null : h2, t1: when1, t2: when2, mae: 100 * (low / e - 1), mfe: 100 * (high / e - 1), ret: 100 * ((x ?? B[i + H].c) / e - 1 - cost) };
    };
    const run = runner(B, tf, g !== "index", patternHeights(B, tf)); let known: ReturnType<typeof run.supports> | null = null, wall: ReturnType<typeof run.overhead> = null, edges = { one: [0, 0], two: [0, 0], wall: [0, 0] }, cls = ["", ""], last: unknown = null;
    for (let i = 0; i < n; i++) {
      // What was known at the close before.
      if (i > first && known) {
        for (const [k, z, [lo, hi]] of [["s1", known.one, edges.one], ["s2", known.two, edges.two]] as const) if (z && B[i - 1].c > hi && B[i - 1].l > hi && B[i].l <= hi) {
          const h = hold(i, lo, hi); if (h) out({ ...base(i), kind: k, cls: cls[k === "s1" ? 0 : 1], ...h, ref: elsewhere(i - 1, lo, hi, true).flatMap(a => { const x = hold(...a); return x ? [x.out] : []; }) });
        }
        if (wall && B[i - 1].h < edges.wall[0] && B[i].h >= edges.wall[0]) {
          const [lo, hi] = edges.wall, h = reject(i, lo, hi);
          if (h) {
            let ok = 0, failed = 0; // after a confirmed breakout: a retest that recovers, and a close back below the zone
            if (h.out === 0) for (let j = h.at + 1; j <= Math.min(n - 1, h.at + look); j++) { if (B[j].c < lo) { failed = 1; break; } if (!ok && j >= h.at + s.retest[0] && j <= h.at + s.retest[1] && B[j].c > hi && B[j].c > B[j - 1].h && B.slice(h.at + 1, j + 1).some(b => b.l <= hi)) ok = 1; }
            out({ ...base(i), kind: "wall", out: h.out, ok, failed, ref: elsewhere(i - 1, lo, hi, false).flatMap(a => { const x = reject(...a); return x ? [x.out] : []; }) });
          }
        }
      }
      run.step(); if (i < first) continue;
      known = run.supports(); wall = run.overhead(); edges = { one: [known.one?.lo ?? 0, known.one?.hi ?? 0], two: [known.two?.lo ?? 0, known.two?.hi ?? 0], wall: [wall?.lo ?? 0, wall?.hi ?? 0] };
      cls = [known.one ? strength(known.one, i, s) : "", known.two ? strength(known.two, i, s) : ""];
      const p = run.plan; if (p && p.at === i && p !== last && reading(run).followed) {
        last = p; const [a, b] = p.targets.picked, c = base(i), cost = c.thin ? 0.013 : 0.003; if (!a || a.p <= B[i].c) continue;
        const x = deal(i, p.lo, a.p, b?.p ?? null, cost); if (!x) continue;
        out({ ...c, kind: "trade", ...x, m1: a.method, close: (a.p - p.hi) / atr[i], ref: days.flatMap(q => { const f = B[q].c / B[i].c, y = deal(q, p.lo * f, a.p * f, b ? b.p * f : null, cost); return y ? [[y.h1, y.h2, y.ret] as [number, number | null, number]] : []; }) });
      }
    }
  }
}
if (shard != null) {
  const w = fs.openSync(outFile, "w"); let buffer: string[] = []; measure(+shard, r => { buffer.push(JSON.stringify(r)); if (buffer.length > 5000) { fs.writeSync(w, buffer.join("\n") + "\n"); buffer = []; } }); fs.writeSync(w, buffer.join("\n") + (buffer.length ? "\n" : "")); fs.closeSync(w); process.exit(0);
}
async function main() {
const tmp = fs.mkdtempSync("/tmp/card-"), parts = Array.from({ length: SHARDS }, (_, k) => `${tmp}/${k}`);
await Promise.all(parts.map((p, k) => new Promise<void>((done, no) => fork(process.argv[1], [dir, extra, String(k), p], { execArgv: process.execArgv }).on("exit", c => (c ? no(new Error(`Part ${k} failed`)) : done())))));
const rows: Row[] = parts.flatMap(p => fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l) as Row)); if (process.env.KEEP) console.log("rows in", tmp); else fs.rmSync(tmp, { recursive: true });

// Market weather, from the Nifty 50 on the day before.
const nifty = toBars(JSON.parse(fs.readFileSync(`${extra}/%5ENSEI.json`, "utf8")).chart.result[0], true), nc = nifty.map(b => b.c), n200 = sma(nc, 200), na = atrSeries(nifty).map((x, i) => x / nc[i]), quiet = [...na.slice(-2500)].sort((a, b) => a - b)[1250];
const at = (d: string) => { let a = 0, b = nifty.length; while (a < b) { const m = (a + b) >> 1; if (nifty[m].d < d) a = m + 1; else b = m; } return Math.max(200, a - 1); };
const market = (d: string) => { const i = at(d), r = nc[i] / nc[i - 126] - 1; return nc[i] > n200[i] && r > 0.05 ? "bull" : nc[i] < n200[i] && r < -0.05 ? "bear" : "sideways"; }, swings = (d: string) => (na[at(d)] > quiet ? "high volatility" : "low volatility");
const middle = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN), three = (a: number[]) => ({ yes: share(a.map(x => +(x === 1))), no: share(a.map(x => +(x === 0))) });
const tests = (r: Test[]) => { const o = three(r.map(x => x.out)), q = three(r.flatMap(x => x.ref)), w = r.filter(x => x.out === 1); return { n: r.length, held: o.yes, randomHeld: q.yes, broke: o.no, randomBroke: q.no, deepest: round(middle(r.map(x => x.deep)), 1), bounceIn: middle(w.map(x => x.time)), best: round(middle(r.map(x => x.best)), 1) }; };
const walls = (r: Wall[]) => { const o = three(r.map(x => x.out)), q = three(r.flatMap(x => x.ref)), b = r.filter(x => x.out === 0); return { n: r.length, rejected: o.yes, randomRejected: q.yes, confirmed: o.no, randomConfirmed: q.no, retested: share(b.map(x => x.ok)), failed: share(b.map(x => x.failed)) }; };
const trades = (r: Trade[]) => { const q = r.flatMap(x => x.ref), two = r.filter(x => x.h2 != null), q2 = q.filter(x => x[1] != null); return {
  n: r.length, hit1: share(r.map(x => x.h1)), randomHit1: share(q.map(x => x[0])), hit2: share(two.map(x => x.h2!)), randomHit2: share(q2.map(x => x[1]!)), days1: middle(r.filter(x => x.h1).map(x => x.t1)), days2: middle(two.filter(x => x.h2).map(x => x.t2)),
  worst: round(middle(r.map(x => x.mae)), 1), best: round(middle(r.map(x => x.mfe)), 1), avg: round(mean(r.map(x => x.ret)), 1), randomAvg: round(mean(q.map(x => x[2])), 1) }; };
const result: Record<string, unknown> = {};
for (const tf of TFS) {
  const all = rows.filter(r => r.tf === tf && r.g === "stock"), of = <K extends Row["kind"]>(r: Row[], k: K) => r.filter(x => x.kind === k) as Extract<Row, { kind: K }>[];
  const cuts: [string, Row[]][] = [["all stocks", all], ["2017 to 2021", all.filter(r => r.d < "2022")], ["2022 to 2023", all.filter(r => r.d >= "2022" && r.d < "2024")], ["2024 on", all.filter(r => r.d >= "2024")],
    ...["bull", "bear", "sideways"].map(m => [m, all.filter(r => market(r.d) === m)] as [string, Row[]]), ...["high volatility", "low volatility"].map(m => [m, all.filter(r => swings(r.d) === m)] as [string, Row[]]),
    ["over ₹1 crore a day", all.filter(r => !r.thin)], ["indices", rows.filter(r => r.tf === tf && r.g === "index")], ["ETFs", rows.filter(r => r.tf === tf && r.g === "ETF")]];
  const table = (k: Row["kind"], f: (r: any[]) => object, list = cuts) => Object.fromEntries(list.map(([name, r]) => [name, of(r, k)] as const).filter(([, r]) => r.length >= 20).map(([name, r]) => [name, f(r)]));
  const years = Array.from({ length: 10 }, (_, k) => String(2017 + k)).map(y => [y, all.filter(r => r.d.startsWith(y))] as [string, Row[]]);
  const by = (k: "s1" | "s2") => Object.fromEntries(["Strong", "Moderate", "Weak", "Unconfirmed"].map(c => [c, of(all, k).filter(x => x.cls === c)] as const).filter(([, r]) => r.length >= 20).map(([c, r]) => [c, tests(r)]));
  const t = of(all, "trade"), out = { s1: table("s1", tests), s1Strength: by("s1"), s2: table("s2", tests), breakout: table("wall", walls), targets: table("trade", trades), targetsByYear: table("trade", trades, years),
    targetsByMethod: Object.fromEntries([...new Set(t.map(x => x.m1))].map(m => [m, trades(t.filter(x => x.m1 === m))])), nearTargets: { share: share(t.map(x => +(x.close < 1))), under: trades(t.filter(x => x.close < 1)), over: trades(t.filter(x => x.close >= 1)) } };
  console.log(`\n${tf.toUpperCase()}`); for (const [k, v] of Object.entries(out)) { console.log(k); console.table(v); }
  result[tf] = { s1: out.s1["all stocks"], s2: out.s2["all stocks"], breakout: out.breakout["all stocks"], targets: out.targets["all stocks"] };
}
save("card", { asOf: rows.reduce((m, r) => (r.d > m ? r.d : m), ""), ...result });
}
main();
