import { Bar, sma, ema, emaLine, rsi, adx, cmf, atrSeries, weekly, monthly } from "./engine/indicators";
import { demark, demarkPlan, PLAN_BARS } from "./engine/demark";
import { patternSignals, rsiDivergence, Signal } from "./engine/patterns";
import { readWaves, wave3Signals, pivots, DAILY_SWING, DAILY_FINE, WEEKLY_SWING, WEEKLY_FINE } from "./engine/elliott";
import { dailyReading, Nested } from "./engine/nesting";
import { BIG_WINDOW, Big } from "./engine/bigpicture";
import { bigCorrection, CORRECTION_SWINGS } from "./engine/correction";
import { bigPullback } from "./engine/pullback";
import { chartPatterns, DAILY, WEEKLY, STRONG } from "./engine/shapes";
import { explainPattern, explainDemark, planText, noPlanText, explainWaves, explainBig, zoneLines, rupees as f, day, Frame } from "./explain";
import { levelsNow, levelUnder, LEVEL_FRAMES, type LevelFrame } from "./engine/levels";
import { rsiStudy } from "./rsi-study";
import { FIXED, type Turns } from "./turn-sizes";
import { FULL_HISTORY, type LookBack } from "./look-back";
import { zoneStudy, monthlyBands, inTheWay, band } from "./zone-study";
import record from "./record.json";
import type { Close, History } from "./data";
import { indicatorPanel, sessionOpen, weekFinished, monthFinished } from "./panel";

export const BEARISH = ["Death cross", "Shooting star", "DeMark sell 9", "DeMark sell 13"];
export function allSignals(B: Bar[]): Signal[] {
  return [...patternSignals(B), ...wave3Signals(B), ...demark(B).events.filter(e => e.i >= 210).map(({ name, i, stop }) => ({ name, i, stop }))].sort((a, b) => a.i - b.i);
}
/** Buy next open, stop at the signal low (risk kept within 3-25%), target 2R, 60 bars, 0.3% cost. */
export function simulate(B: Bar[], i: number, stop: number): { ret: number; r: number } | null {
  if (i + 61 >= B.length) return null;
  const e = B[i + 1].o, s = Math.min(Math.max(stop * 0.995, e * 0.75), e * 0.97), tgt = e + 2 * (e - s);
  let x = B[i + 60].c;
  for (let j = i + 1; j < Math.min(B.length, i + 61); j++) {
    if (B[j].l <= s) { x = j > i + 1 ? Math.min(B[j].o, s) : s; break; }
    if (B[j].h >= tgt) { x = j > i + 1 ? Math.max(B[j].o, tgt) : tgt; break; }
  }
  const ret = x / e - 1 - 0.003;
  return { ret, r: ret / ((e - s) / e) };
}
function frame(B: Bar[], sizes: number[]) {
  const C = B.map(b => b.c), n = B.length, last = (a: number[]) => a[n - 1];
  const r = rsi(C), e26 = ema(C, 26);
  const m = ema(C, 12).map((x, i) => x - e26[i]), sig = ema(m, 9);
  return {
    rsi: last(r), macd: last(m), macdSignal: last(sig), adx: adx(B), cmf: cmf(B), atr: last(atrSeries(B)),
    sma20: last(sma(C, 20)), sma50: last(sma(C, 50)), sma200: last(sma(C, 200)),
    counts: readWaves(B, sizes), demark: demark(B), divergence: rsiDivergence(B), rsiSeries: r,
  };
}
/**
 * The summary card on one timeframe: its levels and short notes. `done` counts the finished bars and `close` is the last finished day's: levels rest on them alone, so a move during the day shifts nothing.
 * An EMA is named when it lies within `beside` rupees of the support. Null when there is too little history.
 */
function cardPlan(B: Bar[], tf: LevelFrame, done: number, close: number, trend: string, emas: [number, number][], beside: number, weeks: Bar[] = []) {
  const now = levelsNow(B.slice(0, done), tf, close, weeks); if (!now) return null;
  const { support, major, majorTurns, trigger, targets, projected, stop, supportLevel, triggerLevel, atr, levels, lost } = now, [t1, t2] = targets, price = B[B.length - 1].c;
  const unit = { daily: "day", weekly: "week", monthly: "month" }[tf], zone = (z: { lo: number; hi: number } | null, edge: "Top" | "Bottom") => (z && f(z.lo) !== f(z.hi) ? ` ${edge} of the ${band(z)} zone.` : "");
  // A target with no past high at its price is projected from the last fall from the top.
  const named = (t: number) => f(t) + (projected[targets.indexOf(t)] ? " (projected)" : ""), closes = tf === "daily" ? "it closes" : `a ${unit} closes`;
  // Measured from the confirmation level, where the plan starts. From today's price the ratio balloons when the stop is just below it.
  const [rr, rr2] = targets.map(t => (t - trigger) / (trigger - stop));
  const isLow = !supportLevel && B.slice(-LEVEL_FRAMES[tf].year - 1).some(b => b.l === support), passed = targets.filter(t => price > t).length;
  // What kind of level the support is: how often price turned there, or the single swing it comes from.
  const turns = supportLevel?.touches ?? [], one = turns[0], when = (d: string) => (tf === "daily" ? `on ${day(d)}` : tf === "weekly" ? `in the week of ${day(d)}` : `in ${new Date(d).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}`);
  const kind = turns.length > 1 ? ` Price has turned there ${turns.length} times.` : one ? ` ${tf === "daily" ? "It" : f(support)} ${tf === "daily" ? "comes from" : "is"} the ${one.t === "H" ? "high" : "low"} set ${when(B[one.i].d)}.` : supportLevel ? " It is the edge of a sideways range." : ` No past level is left below the price, so this is ${isLow ? "the lowest price of the past year" : `one normal ${unit}'s movement below the last ${unit === "day" ? "" : `${unit}'s `}close`}, not a tested support.`;
  const below = levelUnder(levels, price)?.lo ?? null;
  const state = price < support ? ` Price is below it now, but the day has not closed.${below != null && below < support ? ` If it closes here, support moves to ${f(below)}.` : ""}` : price - support < atr ? ` It is within a normal ${unit}'s movement (${f(atr)}), so a dip below it is common and only the close counts.` : "";
  const moved = lost != null ? ` Support moved down from ${f(lost)} after a daily close below it.` : "";
  const averages = emas.filter(([, x]) => Math.abs(x - support) < beside).map(([n]) => n);
  const notes = [
    { title: "Trend", text: trend },
    { title: `If ${closes} above ${f(trigger)}`, text: `Opens ${named(t1)}, then ${named(t2)}.${zone(triggerLevel, "Top")}${price > trigger ? ` Price is above it now${passed ? ` and has already passed target${passed > 1 ? "s 1 and 2" : " 1"}` : ""}, but the ${unit} has not closed.` : ""}` },
    { title: `If ${closes} below ${f(support)}`, text: `The view fails.${zone(supportLevel, "Bottom")}${kind}${moved}${state}${averages.length ? ` The ${averages.join(" and ")}-day EMA ${averages.length > 1 ? "are" : "is"} close to ${f(support)}.` : ""}${major != null ? ` The major support is ${f(major)}${majorTurns > 1 ? `, where price has turned ${majorTurns} times` : ""}.` : ""}` },
  ];
  return { trigger, support, major, targets, rr, rr2, notes };
}
/** Date, open, high, low and close. Very low old prices keep four digits, so that none rounds to zero. */
const compact = (B: Bar[]) => B.map(b => [b.d, ...[b.o, b.h, b.l, b.c].map(x => +(x < 10 ? x.toPrecision(4) : x.toFixed(2)))] as [string, number, number, number, number]);
/** `look`: years whose turns form the bands. `turns`: the reversal that counts as a turn in the Patterns view. `failed` means that the saved numbers could not be read. */
export function analyze(h: History, index: Close[] | null = null, now = Date.now(), turns: Turns & { failed: boolean } = { ...FIXED, failed: false }, look: LookBack = FULL_HISTORY) {
  const B = h.bars;
  if (B.length < 60) throw new Error("Too little price history to analyse (under 60 days)");
  // Only the weekly Elliott count and the bands read prices older than ten years. Everything else, and its past record, uses the last ten.
  const full = h.older?.length ? [...h.older, ...B] : B, long = h.older?.length ? weekly(full) : null;
  const W = weekly(B), d = frame(B, [DAILY_SWING, DAILY_FINE]), w = frame(W, [WEEKLY_SWING, WEEKLY_FINE]);
  // Signals are confirmed by closes, so an unfinished day or week cannot confirm one.
  const open = sessionOpen(B[B.length - 1].d, h.asOf, now), done = { daily: B.length - (open ? 1 : 0), weekly: W.length - (weekFinished(B[B.length - 1].d, h.asOf, now) ? 0 : 1) };
  const price = B[B.length - 1].c, prev = B[B.length - 2].c;
  const above = (x: number) => Number.isFinite(x) && price > x;
  const score = [above(d.sma50), above(d.sma200), above(w.sma20), d.sma50 > d.sma200, d.macd > d.macdSignal].filter(Boolean).length;
  const state = score >= 4 ? "Uptrend" : score <= 1 ? "Downtrend" : "Mixed / basing";
  const sigs = allSignals(B);
  const recent = sigs.filter(s => s.i >= B.length - 15).map(s => {
    const buy = !BEARISH.includes(s.name);
    return { name: s.name, date: B[s.i].d, provisional: s.i >= done.daily, close: B[s.i].c, stop: s.stop, bearish: !buy,
      record: buy ? (record.buy as any)[s.name] ?? null : (record.warn as any)[s.name] ?? null };
  }).reverse();
  const own: Record<string, { n: number; wins: number; sum: number }> = {};
  for (const s of sigs) {
    if (BEARISH.includes(s.name) || s.stop == null) continue;
    const res = simulate(B, s.i, s.stop); if (!res) continue;
    const o = (own[s.name] ??= { n: 0, wins: 0, sum: 0 });
    o.n++; o.wins += res.ret > 0 ? 1 : 0; o.sum += res.ret;
  }
  const history = Object.entries(own).map(([name, o]) => ({ name, n: o.n, win: (100 * o.wins) / o.n, avg: (100 * o.sum) / o.n }))
    .sort((a, b) => b.n - a.n);
  const turnover = B.slice(-20).reduce((s, b) => s + b.c * b.v, 0) / Math.min(20, B.length);

  const main = d.counts[0] ?? null, alt = d.counts[1] ?? null, big = w.counts[0] ?? null;
  const waveConflict = main && big && main.bias !== big.bias ? `The daily count points ${main.bias} but the weekly count points ${big.bias}, so treat both with caution.` : null;
  const closes = B.map(b => b.c), emas = [20, 50, 200].map(n => [n, emaLine(closes, n).at(-1)!] as [number, number]).filter(([, x]) => Number.isFinite(x)), e200 = emas.find(([n]) => n === 200)?.[1], lag = record.levels.ema200.below.excess;
  const trend = `${e200 ? `${above(e200) ? "Above" : "Below"} the 200-day EMA${!above(e200) && lag < 0 ? `, where past breakouts did ${Math.abs(lag)} points worse than the average stock over 60 days` : ""}. ` : ""}RSI is ${d.rsi.toFixed(0)} daily${Number.isFinite(w.rsi) ? ` and ${w.rsi.toFixed(0)} weekly` : ""}.`;
  const allWeeks = long ?? W, allMonths = monthly(full);
  const bands = { daily: zoneStudy(full, "daily", done.daily + full.length - B.length, turns.daily, look.daily), weekly: zoneStudy(allWeeks, "weekly", done.weekly + allWeeks.length - W.length, turns.weekly, look.weekly) };
  const M = monthly(B), months = M.length - (monthFinished(B[B.length - 1].d, h.asOf, now) ? 0 : 1), shut = B[done.daily - 1].c;
  const plans = { daily: cardPlan(B, "daily", done.daily, shut, trend, emas, d.atr / 2) ?? cardPlan(B, "daily", B.length, price, trend, emas, d.atr / 2)!, weekly: cardPlan(W, "weekly", done.weekly, shut, trend, emas, d.atr / 2), monthly: cardPlan(M, "monthly", months, shut, trend, emas, d.atr / 2, W.slice(0, done.weekly)) };
  const elliott: string[] = [];
  const warnings = [...h.adjustments], idle = Math.floor((now - Date.parse(`${B[B.length - 1].d}T00:00:00+05:30`)) / 864e5);
  if (idle > 10) warnings.unshift(`No trades in the feed for ${idle} days, so this price is old. Trading may be suspended or very rare.`);
  if (!h.index && turnover < 2e7) warnings.push("Thinly traded (under ₹2 crore a day): signals are less reliable and exits can be hard.");
  if (B.length < 250) warnings.push("Less than one year of history: long averages and track record are incomplete.");

  const chart = (bars: Bar[], x: Pick<ReturnType<typeof frame>, "rsiSeries" | "counts"> & { demark: Pick<ReturnType<typeof demark>, "marks"> }, keep: number) => {
    const from = Math.max(0, bars.length - keep), C = bars.map(b => b.c);
    const line = (a: number[]) => a.slice(from).map((v, k) => ({ time: bars[from + k].d, value: v })).filter(p => Number.isFinite(p.value));
    return {
      bars: bars.slice(from).map(b => ({ time: b.d, open: b.o, high: b.h, low: b.l, close: b.c })),
      sma20: line(sma(C, 20)), sma50: line(sma(C, 50)), sma200: line(sma(C, 200)), rsi: line(x.rsiSeries),
      demark: x.demark.marks.filter(m => m.i >= from).map(m => ({ time: bars[m.i].d, n: m.n, side: m.side, kind: m.kind, plus: !!m.plus })),
      waves: (x.counts[0]?.points ?? []).filter(p => p.i >= from).map(p => ({ time: bars[p.i].d, value: p.p, label: p.label })),
    };
  };
  // The bigger count as lines to draw, plus its levels and wording.
  const bigView = (b: Big | null, bars: Bar[], tf: Frame, nested?: Nested) => {
    if (!b) return null;
    const at = (p: { i: number; p: number; label: string }) => ({ time: bars[p.i].d, value: p.p, label: p.label }), leg = (from: { i: number; p: number }, points: { i: number; p: number; label: string }[], name = "") => [{ ...from, label: name }, ...points].map(at);
    const main = [b.origin, b.one, b.two, b.three, b.four].filter(p => p != null), usable = b.targets.filter(t => t >= price * 0.4);
    const next = usable.filter(t => (t - b.best) * (b.dir === "up" ? 1 : -1) > 0);
    // A count whose first wave starts where a long price history starts does not know its real starting point.
    const edge = b.trend && Date.parse(B[B.length - 1].d) - Date.parse(full[0].d) > 9.8 * 365.25 * 864e5 && Date.parse(bars[b.start.i].d) - Date.parse(full[0].d) < 30 * 7 * 864e5;
    const found = bigCorrection(b, bars, CORRECTION_SWINGS[tf]), fix = found?.c ?? null, vague = edge && !found?.before; // the zone is a share of a move whose start is not known
    // Where the A-B-C reading already gives levels for the same pullback, only those are shown: it is that correction, or its wave B.
    const pull = fix && (!found!.before || fix.stage !== "A") ? null : bigPullback(b, bars, edge);
    const view = explainBig(b, bars, tf, nested, found, vague, pull), fromStart = edge && !b.four; // here the fail level is the start itself
    // The real start of a rise is at or below the first price, and at least zero, so a target measured from it can only move up by that much times its multiple of wave (1).
    // A fall has no such limit, and a high first price moves the targets too far to quote.
    const loose = edge && b.by === "wave 1", wave1 = edge ? Math.abs(b.one!.p - b.start.p) : 0, from = b.four ?? b.two;
    const highest = (t: number) => t + (Math.abs(t - (from?.p ?? t)) / wave1) * b.start.p;
    const quoted = loose && b.dir === "up" && usable.length > 0 && usable.every(t => highest(t) / t - 1 <= 0.1);
    const limit = `${f(b.start.p)} or ${b.dir === "up" ? "lower" : "higher"}`;
    if (edge) {
      view.sections = view.sections.filter(s => quoted || !loose || !s.title.startsWith("Targets")).map(s =>
        loose && s.title.startsWith("Targets") ? { title: `${s.title} (approximate)`, text: `${s.text} With an earlier start, ${usable.map(t => `${f(t)} could be up to ${f(highest(t))}`).join(" and ")}.` }
        : fromStart && s.title.startsWith("Level") ? { ...s, text: s.text.replace(/Count fails: .*$/, `Count fails: a move past the real start, which is ${limit}.`) } : s);
      view.sections.unshift({ title: "Start not certain", text: `This count starts at ${f(b.start.p)} (${day(bars[b.start.i].d)}), which is only where the usable price history begins. The real start is ${limit}, and older prices could change the reading.${quoted || !loose ? "" : " No targets are shown, because they depend too much on the start."}` });
    }
    // The count rests on these prices, so the reader should know that they were changed.
    const scaled = (tf === "weekly" ? h.olderNotes ?? [] : []).filter(x => x.d > bars[b.start.i].d);
    if (scaled.length) view.sections.push({ title: "Old prices adjusted", text: scaled.map(x => x.note.replace(/\.?$/, ".")).join(" ") });
    const waves = fix ? [fix.a, fix.b, fix.c?.i === fix.b?.i ? null : fix.c].filter(p => p != null) : [];
    const fixLevels = !fix || fix.stage === "done" ? [] : fix.stage === "A" ? [...(vague ? [] : [{ price: fix.zone[0], label: "correction: 38% back" }, { price: fix.zone[1], label: "correction: 62% back" }]), { price: fix.four, label: "wave iv end" }]
      : fix.stage === "B" ? [...(fix.back! > 0.786 ? [] : [{ price: fix.bZone![0], label: "B: 38% of A" }, { price: fix.bZone![1], label: "B: 79% of A" }]), { price: fix.a!.p, label: `A end: C starts ${fix.dir === "up" ? "above" : "below"}` }]
      : fix.targets.map(t => ({ price: t.p, label: t.k === 1 ? "C = A" : `C = ${t.k} × A` }));
    return {
      ...view, dir: b.dir, stage: b.stage, bars: bars.length - b.start.i,
      correction: fix && { stage: fix.stage, dir: fix.dir, points: waves.length ? leg(fix.from, waves) : [], levels: fixLevels.filter(l => l.price >= price * 0.4) },
      zone: pull && !fix && pull.state !== "past" ? zoneLines(pull, price, `wave (${pull.wave})`) : [],
      prior: b.trend ? [] : b.prior.points.length ? leg(b.start, b.prior.points, "Start") : leg(b.start, [{ ...b.origin, label: "" }], "Start"), main: main.map(at),
      priorInner: b.prior.inner ? leg(b.prior.points[1], [...b.prior.inner, { ...b.prior.points[2], label: "" }]) : [],
      insideThree: b.insideThree.kind === "five" ? leg(b.two!, b.insideThree.points) : [], insideFour: b.insideFour.points.length ? leg(b.three!, b.insideFour.points) : [],
      insideOne: b.insideOne.points.length ? leg(b.origin, b.insideOne.points) : [], insideTwo: b.one && b.insideTwo.points.length && !(fix && !found!.before) ? leg(b.one, b.insideTwo.points) : [],
      levels: { first: b.first, hurdle: b.hurdle === b.first ? null : b.hurdle, turn: b.turn, confirm: b.confirm, warning: b.warning, invalid: b.invalid, fromStart, targets: loose && !quoted ? [] : next, approx: loose },
    };
  };
  const { daily: nested, week: weekBig } = dailyReading(B, long ?? W);
  const bigDaily = bigView(nested.big, B, "daily", nested), bigWeekly = bigView(weekBig, long ?? W, "weekly");
  elliott.push(bigDaily ? `${bigDaily.heading}. ${bigDaily.sections.find(s => s.title.startsWith("Level"))!.text}` : "Too little history for an Elliott reading.");
  if (bigDaily && bigWeekly && nested.fit !== "fits" && nested.fit !== "refitted" && bigDaily.dir !== bigWeekly.dir) elliott.push(`The weekly Elliott reading points ${bigWeekly.dir} and the daily one points ${bigDaily.dir}. When they disagree, give the daily count less weight.`);
  const patterns = (bars: Bar[], tf: Frame, zones: ReturnType<typeof zoneStudy>) => chartPatterns(bars, tf === "daily" ? DAILY : WEEKLY, done[tf]).map((p, _, found) => {
    const way = inTheWay(zones.list, p.side, p.level, p.targets[1]).map(z => ({ band: band(z), near: p.side === "up" ? z.lo : z.hi })), rivals = found.filter(x => x.stage === "confirmed" && !x.back && x.side !== p.side).map(x => x.name.toLowerCase());
    const at = (x: { i: number; p: number }) => ({ time: bars[x.i].d, value: x.p }), last = bars.length - 1;
    return {
      name: p.name, side: p.side, stage: p.stage, hit1: p.hit1, back: p.back, light: p.stage === "confirmed" && p.volume < STRONG, level: p.level, stop: p.stop, targets: p.targets,
      upside: p.targets.map(t => (t / price - 1) * 100), breakout: p.stage === "confirmed" ? bars[p.at].d : null, bars: last - p.start,
      points: p.points.map(x => ({ ...at(x), label: x.label, high: x.p >= (bars[x.i].h + bars[x.i].l) / 2 })),
      outline: p.outline.map(l => l.filter((x, k) => !k || x.i > l[k - 1].i).map(at)),
      line: [p.start, last].map(i => at({ i, p: p.line.p + p.line.slope * (i - p.line.i) })),
      explain: explainPattern(p, bars, tf, way, rivals),
    };
  });
  // The DeMark signal in play, with its trigger, stop and target.
  const plan = (bars: Bar[], x: ReturnType<typeof frame>, tf: Frame) => {
    const p = demarkPlan(x.demark, bars, done[tf], PLAN_BARS[tf]); if (!p) return null;
    const away = (v: number) => (v / price - 1) * 100;
    return { ...planText(p, bars, tf, done[tf]), side: p.side, trigger: p.trigger, stop: p.stop, target: p.target, fired: p.fired == null ? null : bars[p.fired].d, bars: bars.length - p.i, away: { target: away(p.target), stop: away(p.stop) } };
  };
  const view = (bars: Bar[], x: ReturnType<typeof frame>, tf: Frame, zones = bands[tf]) => ({ zones, patterns: patterns(bars, tf, zones), demark: explainDemark(x.demark, bars, tf, done[tf]), plan: plan(bars, x, tf), noPlan: noPlanText(x.demark, bars, tf, done[tf]), waves: explainWaves(x.counts, bars, tf), big: tf === "daily" ? bigDaily : bigWeekly, rsi: rsiStudy(bars, x.rsiSeries, tf, done[tf]) });
  const strip = (x: ReturnType<typeof frame>) => ({
    rsi: x.rsi, macd: x.macd, macdSignal: x.macdSignal, adx: x.adx, cmf: x.cmf, atr: x.atr,
    sma20: x.sma20, sma50: x.sma50, sma200: x.sma200, divergence: x.divergence, counts: x.counts,
    demark: { buySetup: x.demark.buySetup, sellSetup: x.demark.sellSetup, countdown: x.demark.countdown, support: x.demark.tdstSupport, resistance: x.demark.tdstResistance },
  });
  const views = { daily: view(B, d, "daily"), weekly: view(W, w, "weekly") };
  return {
    symbol: h.symbol, name: h.name, asOf: h.asOf, lastBar: B[B.length - 1].d, price, change: (price / prev - 1) * 100,
    state, turns, look, plans, prices: compact(B), /** Usable days before the last ten years, for the bands and the longest charts. `adjusted`: splits or demergers were applied to them. */ older: { prices: compact(h.older ?? []), adjusted: !!h.olderNotes?.length }, elliott, warnings, mainCount: main, altCount: alt, waveConflict,
    daily: strip(d), weekly: strip(w), panel: indicatorPanel(B, W, h.asOf, index, now), forming: views.daily.patterns.filter(p => p.stage === "forming").map(p => ({ name: p.name, level: p.level, note: `Confirmed only by a close ${p.side === "up" ? "above" : "below"} this level.` })), recent, history,
    charts: { /** The Elliott view draws `fullDaily()` instead. */ daily: chart(B, d, BIG_WINDOW.daily), weekly: chart(W, w, W.length), /** The full history, for the weekly Elliott count only. Null when there is nothing older than ten years. */ long: long && chart(long, { rsiSeries: rsi(long.map(b => b.c)), counts: [], demark: { marks: [] } }, long.length) },
    views, /** Bands of the monthly Levels chart. */ monthlyZones: monthlyBands(allMonths, months + allMonths.length - M.length, turns.monthly, look.monthly),
  };
}
export type Analysis = ReturnType<typeof analyze>;
export type DemarkLevels = Analysis["views"]["daily"]["plan"];
export type PatternView = Analysis["views"]["daily"]["patterns"][number];
export type ZonesView = Analysis["views"]["daily"]["zones"];
export type BigChart = Analysis["views"]["daily"]["big"];
export type RsiView = Analysis["views"]["daily"]["rsi"];
