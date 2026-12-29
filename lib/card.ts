import { type Bar, monthly, weekly } from "./engine/indicators";
import { averages, momentum, profile, reaction, reading, runCard, strength, trendLine, trendOf, type Average, type Height, type Profile, type Run, type Strength, type Target, type Tf, type Zone } from "./engine/card";
import { DAILY, scan, WEEKLY } from "./engine/shapes";
import { day, rupees as f } from "./explain";
// Turns the level engine's state into what the summary card shows. Each timeframe is read on its own: nothing here mixes, averages or weights them.

export const TFS: Tf[] = ["daily", "weekly", "monthly"];
const UNIT = { daily: "day", weekly: "week", monthly: "month" } as const;
export type LevelView = {
  /** Reference price and the zone's edges. */ ref: number; lo: number; hi: number;
  source: string; strength: Strength | null; status: string; tests: number | null; held: number | null; formed: string | null; validated: string | null;
  /** Why this level, what else is at the same price, and what ends it. */ why: string; also: string[]; ends: string;
};
export type CardView = {
  tf: Tf; /** The last finished candle. */ asOf: string;
  s1: LevelView | null; s2: LevelView | null; breakout: LevelView | null; t1: LevelView | null; t2: LevelView | null;
  trend: { text: string; why: string }; status: string; statusWhy: string; targetStatus: string; volume: string;
  momentum: ReturnType<typeof momentum>;
  /** Entry at the top of the breakout zone and stop at the bottom of primary support, at least one ATR away. */ rr: number | null; rr2: number | null;
};
const when = (d: string, tf: Tf) => (tf === "daily" ? day(d) : tf === "weekly" ? `week of ${day(d)}` : new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }));
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const band = (z: { lo: number; hi: number }) => (f(z.lo) === f(z.hi) ? f(z.lo) : `${f(z.lo)} to ${f(z.hi)}`);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Upward chart patterns with the bar that broke out, for measured moves. Monthly charts have none, because the pattern rules exist for days and weeks only. */
export function patternHeights(B: Bar[], tf: Tf): Height[] {
  if (tf === "monthly") return [];
  return scan(B, tf === "daily" ? DAILY : WEEKLY).events.filter(e => e.side === "up").map(e => ({ name: e.name, at: e.at, level: e.level, height: e.height })).sort((a, b) => a.at - b.at);
}
/** What else is at a level. Averages, volume and lines are evidence only and never create one. */
function evidence(z: { lo: number; hi: number }, run: Run, av: Average[], vol: Profile | null): string[] {
  const near = run.s.join * run.atr[run.i], at = (p: number) => p >= z.lo - near && p <= z.hi + near, out: string[] = [], unit = UNIT[run.tf];
  for (const a of av) if (a.role && at(a.value)) out.push(`${a.n}-${unit} average at ${f(a.value)}`);
  if (vol) { if (at(vol.poc)) out.push(`Most traded price of the last ${vol.to - vol.from + 1} ${unit}s, ${f(vol.poc)}`); else { const h = vol.high.find(at); if (h) out.push(`Heavy past trading at ${f(h)}`); } }
  for (const [side, name] of [["high", "Line along the highs"], ["low", "Line along the lows"]] as const) { const l = trendLine(run, side); if (l && at(l.p)) out.push(`${name}, touched ${times(l.touches)}, now at ${f(l.p)}`); }
  return out;
}
function zoneView(z: Zone, run: Run, status: string, ends: string, av: Average[], vol: Profile | null): LevelView {
  const { B, tf, s, i } = run, lows = z.swings.filter(x => x.side === "low").length, highs = z.swings.length - lows, r = reaction(z);
  const parts = [lows && (lows > 1 ? `${lows} swing lows` : "a swing low"), highs && (highs > 1 ? `${highs} swing highs` : "a swing high"), z.range && "the edge of a sideways range"].filter(Boolean) as string[];
  const role = z.breaks ? (z.role === "support" ? "Old resistance, now support" : "Old support, now resistance") : z.range && !z.swings.length ? "Range edge" : z.swings.length > 1 ? `${lows && highs ? "Swing highs and lows" : lows ? "Swing lows" : "Swing highs"}` : lows ? "Swing low" : "Swing high";
  const turned = z.held ? ` Since then price came back ${times(z.tests)} and turned away ${z.held === z.tests ? (z.held === 1 ? "that time" : "each time") : times(z.held)}.` : z.tests ? ` Since then price came back ${times(z.tests)}, without a clear turn yet.` : "";
  return {
    ref: z.ref, lo: z.lo, hi: z.hi, source: role, strength: strength(z, i, s), status, tests: z.tests, held: z.held, formed: when(B[z.formed].d, tf), validated: z.lastHeld == null ? null : when(B[z.lastHeld].d, tf),
    why: `Made by ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}${r ? `, with a move away of up to ${r.toFixed(1)} times the normal ${UNIT[tf]}'s range` : ""}.${turned}`, also: evidence(z, run, av, vol), ends,
  };
}
/** `B` may end with an unfinished candle: `done` counts the finished ones, and `days` are the finished days, whose closes can weaken a weekly or monthly support early. */
export function cardView(B: Bar[], tf: Tf, done: number, days: Bar[], price: number, volume: boolean): { view: CardView; run: Run } | null {
  const F = B.slice(0, done), run = runCard(F, tf, volume, patternHeights(F, tf)); if (!run) return null;
  const r = reading(run), { s, i } = run, unit = UNIT[tf], a = run.atr[i], av = averages(run), vol = profile(run), live = B[done] as Bar | undefined, shut = days[days.length - 1].c, W = weekly(days), weekShut = days.length > 1 ? W[W.length - 1].c : shut;
  const z = r.zone, up = r.followed ?? z, on = r.followed;
  // An unfinished candle can only show an attempt, never a close.
  const tried = !on && !r.waiting && z != null && live != null && live.h > z.hi, status = tried ? "Intraday breakout attempt" : r.status;
  const ratio = z?.breakout && on ? z.breakout.volume : null, volumeText = !volume ? "Volume is not available for an index, so it cannot confirm a breakout." : ratio != null ? `Volume on the breakout ${unit} was ${ratio.toFixed(1)} times the 20-${unit} average, which ${ratio >= s.volume ? "confirms" : "does not confirm"} it.` : "";
  const T = on && z?.breakout ? `${when(run.B[z.breakout.first].d, tf)}` : "";
  const statusWhy = !z ? "There is no past resistance above the price." : on ? {
    "Confirmed breakout": `Closed above ${f(on.hi)} (${T})${z.breakout?.route === "B" ? " by half an ATR on heavy volume" : ` and again the next ${unit}`}.${z.breakout?.retest === "none" ? " Price did not come back to test it in time." : ""}`,
    "Retest pending": `Confirmed after the close above ${f(on.hi)} (${T}). Price has not come back to the zone.`, "Retest in progress": `Confirmed after the close above ${f(on.hi)} (${T}). Price is back at the zone and has not recovered from it.`,
    "Support defence observed": `Confirmed after the close above ${f(on.hi)} (${T}). Price dipped into the zone and closed in the upper half of its range, but has not recovered yet.`,
    "Successful retest": `Confirmed after the close above ${f(on.hi)} (${T}). Price came back to the zone and recovered above it.`,
  }[r.status as string] ?? "" : r.waiting ? `Closed above ${f(z.hi)}. The next ${unit} must close above it too${volume ? `, or this one needed half an ATR on ${s.volume} times normal volume` : ""}.`
    : status === "Intraday breakout attempt" ? `Traded above ${f(z.hi)} ${tried ? `, but the ${unit} has not closed` : "but did not close clearly above it"}.`.replace(" ,", ",") : r.failed ? `Price closed back below ${f(r.failed.lo)} after breaking out.` : `Price has not closed above ${f(z.hi)}.`;
  const lower = (x: Zone, major: boolean) => {
    const closed = tf === "daily" ? `a close below ${f(x.lo)}` : `a ${tf} close below ${f(x.lo)}`;
    const weak = major && weekShut < x.lo ? "Major structural weakness" : tf !== "daily" && shut < x.lo ? "Weakening" : price < x.lo ? "Price below it now" : x.testing ? "Being tested" : "Active";
    return zoneView(x, run, weak, `${cap(closed)} ends it, and the next support below takes over.${weak === "Weakening" ? ` A day has closed below it, but the ${unit} has not.` : ""}${major ? " A weekly close below it is a sign of major structural weakness." : ""}`, av, vol);
  };
  const s1 = r.one && lower(r.one, false), s2 = r.two && lower(r.two, true);
  const breakout = z && zoneView(z, run, on ? "Broken, now support" : r.waiting ? "Awaiting confirmation" : "Active", on ? `A close below ${f(on.lo)} makes the breakout fail, and its targets no longer count.` : `Confirmed by two closes in a row above ${f(z.hi)}${volume ? `, or one close at least half an ATR above it on ${s.volume} times normal volume` : ""}.`, av, vol);
  const aim = (t: Target | null, k: 0 | 1): LevelView | null => {
    if (!t || !up) return null; const near = s.join * a, same: string[] = [], other: string[] = [];
    for (const p of r.targets.projections) {
      if (p.method === t.method && p.why === t.why) continue;
      const fit = p.targets.find(x => x >= t.lo - near && x <= t.hi + near), name = `${cap(p.method)} (${p.why})`;
      if (fit != null) same.push(`${name} gives ${f(fit)}, the same area`); else other.push(`${name} gives ${f(p.targets[k])}`);
    }
    const hit = on?.hit[k], share = { "range height": s.measured, "chart pattern": s.measured, Fibonacci: s.fib, "past resistance": null }[t.method], gap = vol?.low.find(x => x > up.hi && x < t.lo);
    const status = hit != null ? `Reached (${when(run.B[hit].d, tf)})` : on ? "Active" : r.targetStatus === "Invalidated" ? "Invalidated" : "Not activated";
    const ends = on ? `A close below ${f(on.lo)} cancels it.` : `Active only once the breakout above ${f(up.hi)} is confirmed.`;
    const seen = t.zone ? zoneView(t.zone, run, status, ends, av, vol) : { ref: t.p, lo: t.lo, hi: t.hi, source: cap(t.method), strength: null, status, tests: null, held: null, formed: null, validated: null, why: `No past resistance is left there, so it is calculated from ${t.why}${share ? `, using ${share.map(x => `${+(x * 100).toFixed(1)}%`).join(" and ")}` : ""}.`, also: [], ends };
    return { ...seen, ref: t.p, lo: t.lo, hi: t.hi, also: [...seen.also, ...same, ...other, ...(k === 0 && gap ? [`Little was traded near ${f(gap)}, so price may pass it quickly`] : [])] };
  };
  const entry = up?.hi ?? null, stop = entry != null && r.one ? Math.min(r.one.lo, entry - a) : null, ratioTo = (t: Target | null) => (t && entry != null && stop != null && t.p > entry ? (t.p - entry) / (entry - stop) : null);
  const trend = trendOf(run);
  return { run, view: {
    tf, asOf: when(F[F.length - 1].d, tf), s1, s2, breakout, t1: aim(r.targets.picked[0], 0), t2: aim(r.targets.picked[1], 1), trend: { text: trend.trend, why: trend.why }, status, statusWhy, targetStatus: r.targetStatus, volume: volumeText,
    momentum: momentum(run), rr: ratioTo(r.targets.picked[0]), rr2: ratioTo(r.targets.picked[1]),
  } };
}
/** The three timeframes, each from its own candles. `done` counts finished candles. Where another timeframe has a level at the same price, it is named under its own label. */
export function cards(D: Bar[], done: Record<Tf, number>, volume = true): Record<Tf, CardView | null> {
  const price = D[D.length - 1].c, days = D.slice(0, done.daily), set = { daily: D, weekly: weekly(D), monthly: monthly(D) }, out = Object.fromEntries(TFS.map(tf => [tf, cardView(set[tf], tf, done[tf], days, price, volume)?.view ?? null])) as Record<Tf, CardView | null>;
  const KEYS = [["s1", "primary support"], ["s2", "major support"], ["breakout", "breakout level"]] as const, notes: [LevelView, string][] = [];
  for (const tf of TFS) for (const [k] of [...KEYS, ["t1"], ["t2"]] as const) {
    const x = out[tf]?.[k as "s1"]; if (!x) continue;
    for (const o of TFS) if (o !== tf) for (const [q, name] of KEYS) { const y = out[o]?.[q]; if (y && y.ref >= x.lo && y.ref <= x.hi) notes.push([x, `${cap(o)} ${name} at ${f(y.ref)}`]); }
  }
  for (const [x, t] of notes) x.also.push(t);
  return out;
}
