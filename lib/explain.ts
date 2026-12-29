import type { Bar } from "./engine/indicators";
import { sma } from "./engine/indicators";
import { type DeMark, type DeMarkPlan, demarkPlan, followPlan, lastThirteen, PLAN_BARS, REACT } from "./engine/demark";
import { type Count, type Point, DAILY_FINE, WEEKLY_FINE } from "./engine/elliott";
import { type Big, type Legs, split } from "./engine/bigpicture";
import { extended } from "./engine/forms";
import type { Nested } from "./engine/nesting";
import type { Correction, bigCorrection } from "./engine/correction";
import { type Pullback, countPullback } from "./engine/pullback";
import { type Found, BREAKDOWN, STRONG } from "./engine/shapes";
import record from "./record.json";
// Plain-language explanations. Every number is computed; nothing here is written by a model.
export type Section = { title: string; text: string };
export type Frame = "daily" | "weekly";
export const rupees = (x: number) => "₹" + x.toLocaleString("en-IN", { minimumFractionDigits: x < 100 ? 2 : 0, maximumFractionDigits: x < 100 ? 2 : 0 });
const f = rupees;
export const signed = (x: number, d = 1) => `${x > 0 ? "+" : ""}${x.toFixed(d)}%`;
export const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const span = (tf: Frame) => (tf === "daily" ? "day" : "week");
const buyRecord = record.buy as Record<string, { n: number; win: number; avg: number } | undefined>;
type FormingRecord = { n: number; broke: number; random: number };
type SlippedRecord = { n: number; hit1: number; random: number };
type PatternRecord = { n: number; hit1: number; hit2: number; randomHit1: number; randomHit2: number };
const patternRecord = { daily: record.patterns.records, weekly: record.patterns.weekly } as Record<Frame, Record<string, PatternRecord | undefined>>;
/** How long the backtests followed a signal on each timeframe. */
export const FOLLOWED: Record<Frame, string> = { daily: "60 trading days", weekly: "26 weeks" };
/** Fewer tested cases than this get a warning beside the record. */
export const FEW = 100;

const MEANING: Record<string, string> = {
  "Ascending triangle": "Sellers keep appearing at one price while buyers pay more on every dip. If the sellers run out, price can move up quickly.",
  "Cup and handle": "A rounded decline and recovery back to the old high, then a small pullback as the last sellers leave. It usually continues an uptrend.",
  "Flag / pennant": "A sharp rise followed by a short, shallow pause. Holding most of the gain suggests that buyers are still in control.",
  "Double bottom": "Price fell to the same area twice and buyers defended it both times. It can end a decline once price clears the peak between the two lows.",
  "Inverse head and shoulders": "Three lows with the middle one deepest. The higher third low shows that sellers are losing strength after a decline.",
  "Falling wedge": "Lows and highs are both falling, but the range is narrowing, so each push down achieves less. It often resolves upward.",
  "Symmetrical triangle": "Lower highs and higher lows squeeze price into a narrow range. Either side can win, so the direction of the break matters.",
  "Rectangle": "Price is moving between a floor and a ceiling while buyers and sellers are balanced. A close outside the range shows which side has won.",
  "Head and shoulders": "Three highs with the middle one tallest. The lower third high shows that buyers are losing strength after a rise.",
  "Double top": "Price was turned back twice from the same area. It can end a rise once price falls through the low between the two highs.",
  "Triple bottom": "Price fell to the same area three times and buyers defended it each time. It can end a decline once price clears the highest peak between the lows.",
  "Triple top": "Price was turned back three times from the same area. It can end a rise once price falls through the lowest dip between the highs.",
  "Rising wedge": "Highs and lows are both rising, but the range is narrowing, so each push up achieves less. It often resolves downward.",
  "Bear flag / pennant": "A sharp fall followed by a short, shallow pause. Failing to win back much of the fall suggests that sellers are still in control.",
  "Rounding bottom": "A slow, bowl-shaped turn from falling to rising. Selling fades little by little and buyers gradually take over.",
  "Broadening pattern": "Highs get higher and lows get lower, so the range keeps widening. Neither side is in control, and swings can be violent.",
  "Descending triangle": "Buyers keep appearing at one price while sellers accept less on every bounce. If the buyers run out, price can fall quickly.",
};
/** `way`: support or resistance zones between the breakout level and target 2, nearest first. `rivals`: confirmed patterns that point the other way. */
export function explainPattern(p: Found, B: Bar[], tf: Frame, way: { band: string; near: number }[] = [], rivals: string[] = []): Section[] {
  const price = B[B.length - 1].c, up = p.side === "up", away = (x: number) => signed((x / price - 1) * 100), v20 = sma(B.map(b => b.v), 20);
  const beyond = up ? "above" : "below", against = up ? "below" : "above", confirmed = p.stage === "confirmed", s = span(tf);
  const w = (record.stages[tf].forming as Record<string, FormingRecord | undefined>)[p.name], slip = (record.stages[tf].slipped as Record<"up" | "down", SlippedRecord>)[p.side], age = B.length - 1 - p.at, tested = tf === "daily" ? 60 : 26;
  const ratio = (t: number) => (Math.abs(t - p.level) / Math.abs(p.level - p.stop)).toFixed(1), broke = up ? "break out" : "break down";
  const sloped = Math.abs(p.line.slope) > 0 ? ` The line is sloped, so the level moves a little each ${s}.` : "";
  const r = patternRecord[tf][p.name], edge = r ? r.hit1 - r.randomHit1 : 0;
  // A gap smaller than two standard errors, or 4 points, is treated as noise.
  const noise = r ? Math.max(4, 200 * Math.sqrt((r.hit1 / 100) * (1 - r.hit1 / 100) / r.n)) : 0;
  return [
    { title: "What it means", text: MEANING[p.name.replace(BREAKDOWN, "")] },
    { title: "Why it qualifies here", text: `Since ${day(B[p.start].d)}, ${p.facts.join(", and ")}.` },
    { title: "Status", text: confirmed
      ? `Confirmed. Price closed ${beyond} ${f(p.level)} on ${tf === "daily" ? "" : "the week of "}${day(B[p.at].d)} and is now ${f(price)}.${(up ? price < p.level : price > p.level) ? ` It has slipped back ${against} the ${up ? "breakout" : "breakdown"} level. In past cases that did so, ${slip.hit1}% still reached target 1 before the stop, against ${slip.random}% from random days with the same distances.` : ""}${p.hit1 ? " Target 1 has already been reached." : ""}${age > tested ? ` The ${up ? "breakout" : "breakdown"} is ${age} ${s}s old, and the record below followed only ${tested}, so give it less weight.` : ""}${rivals.length ? ` Another confirmed pattern points the other way (${rivals.join(", ")}), so the chart is giving mixed signals.` : ""}`
      : `Still forming. It is confirmed only by a close ${beyond} ${f(p.level)}, which is ${away(p.level)} from the current price.${sloped}${(up ? price > p.level : price < p.level) ? ` Price is ${beyond} it now, but the ${s} has not finished.` : ""}${p.below != null ? ` It can also break the other way: a close below ${f(p.below)} (${away(p.below)}) would be a breakdown.` : ""}${w && w.n >= FEW ? ` Of ${w.n.toLocaleString("en-IN")} seen at this stage, ${w.broke}% went on to ${broke} within ${FOLLOWED[tf]} before hitting the stop. Random days with the same distances managed ${w.random}%.` : ""}` },
    { title: "Volume", text: confirmed && !Number.isFinite(p.volume) ? "An index has no traded volume of its own, so the break cannot be checked against volume." : confirmed ? `The ${up ? "breakout" : "breakdown"} came on ${p.volume.toFixed(1)} times the 20-${s} average volume, which is ${p.volume >= STRONG ? "strong" : "light"} (strong means at least ${STRONG} times).${up ? " In tests, light and strong breakouts both did about as well as chance, so light volume does not cancel the pattern." : ""}`
      : `Strong volume means at least ${STRONG} times the 20-${s} average. A break on lighter volume still counts and is labelled as light.` },
    { title: confirmed ? "Targets" : `Targets if it breaks ${up ? "out" : "down"}`, text: `Target 1 is ${f(p.targets[0])} (${away(p.targets[0])}) and target 2 is ${f(p.targets[1])} (${away(p.targets[1])}). ${p.name === "Flag / pennant" || p.name === "Bear flag / pennant" ? "The pole" : "The pattern"} is ${f(p.height)} tall. Target 2 is that full height measured from the ${up ? "breakout" : "breakdown"} and target 1 is 62% of it. From the ${up ? "breakout" : "breakdown"} level, the reward is ${ratio(p.targets[0])} and ${ratio(p.targets[1])} times the risk to the stop.` },
    { title: up ? "Resistance on the way" : "Support on the way", text: way.length ? `${way.slice(0, 3).map(z => `${z.band} (${away(z.near)})`).join(", then ")}.${p.hit1 ? "" : (up ? way[0].near < p.targets[0] : way[0].near > p.targets[0]) ? " The first one comes before target 1, so price may pause there." : " The first one comes after target 1."}` : `No ${up ? "resistance" : "support"} zone lies ahead before target 2.` },
    { title: "What cancels it", text: `A move ${against} ${f(p.stop)} (${away(p.stop)}).` },
    { title: "Past record", text: (!r ? "Too few past cases to test." :
      `${r.n < FEW ? "Few cases, so read this loosely. " : ""}In ${r.n.toLocaleString("en-IN")} past ${up ? "breakouts" : "breakdowns"} on ${tf} charts, ${r.hit1}% reached target 1 and ${r.hit2}% reached target 2 within ${FOLLOWED[tf]}, before the stop. Random days with the same distances managed ${r.randomHit1}% and ${r.randomHit2}%, so this pattern has done ${edge > noise ? "somewhat better than" : edge < -noise ? "worse than" : "about the same as"} chance.`) },
  ];
}
function buyText(name: string, label: string) {
  const r = buyRecord[name], base = buyRecord["Random day (benchmark)"]!;
  return r ? `${label}: ${r.n.toLocaleString("en-IN")} cases, ${r.win}% winners, average ${signed(r.avg)} per trade (random entry: ${signed(base.avg)}).` : `${label}: not tested.`;
}
type LevelRecord = { n: number; fired: number; hit: number; random: number };
const slipped = (p: DeMarkPlan, B: Bar[]) => { const c = B[B.length - 1].c; return p.fired != null && (p.side === "buy" ? c < p.trigger : c > p.trigger); };
/** Why no DeMark levels are drawn: what became of the latest 9 or 13. */
export function noPlanText(d: DeMark, B: Bar[], tf: Frame, done = B.length): string {
  const e = d.events.at(-1); if (!e) return "None has completed yet.";
  const p = followPlan(e, B, done), old = e.i < B.length - 1 - PLAN_BARS[tf];
  return `The latest, a ${p.side} ${p.n} ${tf === "daily" ? "on" : "in the week of"} ${day(B[e.i].d)}, ${p.state === "failed" ? "failed: price closed beyond its risk level." : p.state === "reached" ? "has already reached its target." : old ? "is too old to use." : "has no room left to its target."}`;
}
/** The line above the DeMark chart: which signal the levels belong to and where it stands. */
export function planText(p: DeMarkPlan, B: Bar[], tf: Frame, done = B.length) {
  const buy = p.side === "buy", s = span(tf), on = (i: number) => `${tf === "daily" ? "" : "week of "}${day(B[i].d)}`;
  return {
    heading: `${tf === "daily" ? "Daily" : "Weekly"} ${p.side} ${p.n}, ${on(p.i)}`,
    status: p.fired != null ? `Triggered ${tf === "daily" ? "on" : "in the"} ${on(p.fired)}.${slipped(p, B) ? ` Price has since slipped back ${buy ? "below" : "above"} the trigger, which weakens the signal.` : ""}` : `Waiting for a close ${buy ? "above" : "below"} ${f(p.trigger)}.${p.i >= done ? ` The ${p.n} is not final until the ${s} ends.` : ""}`,
  };
}
function explainPlan(d: DeMark, B: Bar[], tf: Frame, done: number): Section[] {
  const p = demarkPlan(d, B, done, PLAN_BARS[tf]);
  if (!p) return [{ title: "Trigger, support and target", text: `No completed 9 or 13 is in play. ${noPlanText(d, B, tf, done)} The lines on the chart are the general levels from the daily chart, not DeMark levels.` }];
  const buy = p.side === "buy", s = span(tf), price = B[B.length - 1].c, away = (x: number) => `${f(x)} (${signed((x / price - 1) * 100)})`;
  const r = (record.demark[tf] as Record<string, { levels: LevelRecord } | undefined>)[`DeMark ${p.side} ${p.n}`]?.levels;
  const noise = r ? Math.max(4, 200 * Math.sqrt((r.hit / 100) * (1 - r.hit / 100) / r.n)) : 0, edge = r ? r.hit - r.random : 0;
  return [
    { title: buy ? "Trigger, support and target" : "Trigger, resistance and target", text: `These belong to the ${p.side} ${p.n}. ${p.fired != null
      ? `Trigger: passed ${tf === "daily" ? "on" : "in the week of"} ${day(B[p.fired].d)}, when price closed ${buy ? "above" : "below"} ${f(p.trigger)}.${slipped(p, B) ? ` Price has since slipped back ${buy ? "below" : "above"} it, which weakens the signal.` : ""}`
      : `Trigger: a close ${buy ? "above" : "below"} ${away(p.trigger)}, the close four ${s}s earlier. It moves each ${s} until it is passed.`} ${buy ? "Support" : "Resistance"}: ${away(p.stop)}, one bar's range ${buy ? "below the lowest" : "above the highest"} point of the move. A close ${buy ? "below" : "above"} it means the signal has failed. Target: ${away(p.target)}, the ${buy ? "highest" : "lowest"} point of the 9-count behind the signal (its TDST level). DeMark sets no price target of its own, so this level is used as the first hurdle for a ${buy ? "bounce" : "pullback"}.` },
    { title: "Record of these levels", text: !r ? "Not tested." : `In past ${p.side} ${p.n}s on ${tf} charts, ${r.fired}% triggered with room left to the target. Of those ${r.n.toLocaleString("en-IN")} cases, ${r.hit}% reached the target before failing, within ${FOLLOWED[tf]}. Random days with the same distances managed ${r.random}%, so the levels have done ${edge > noise ? "somewhat better than" : edge < -noise ? "worse than" : "about the same as"} chance.` },
  ];
}
export function explainDemark(d: DeMark, B: Bar[], tf: Frame, done = B.length): Section[] {
  const n = B.length, price = B[n - 1].c, s = span(tf), out: Section[] = [];
  const side = d.buySetup ? "buy" : d.sellSetup ? "sell" : null, count = d.buySetup || d.sellSetup, below = side === "buy";
  out.push({ title: "What it measures", text: "DeMark counts look for a move that is running out of steam. A buy count builds while price falls and a sell count builds while price rises. A 9 warns of a pause or a turn, and a 13 is the later, stronger warning." });
  out.push({ title: "Setup now (count to 9)", text: !side ? "No setup is running." :
    `${count >= 9 ? `The ${side} setup is complete, and closes have kept going the same way for ${count} ${s}s` : `${side === "buy" ? "Buy" : "Sell"} setup at ${count} of 9`}. Each count needs a close ${below ? "below" : "above"} the close four ${s}s earlier. The next ${s} must close ${below ? "below" : "above"} ${f(B[n - 4].c)} to ${count >= 9 ? "extend the run" : "keep it going, otherwise it resets"}.${done < n ? ` This ${s} has not finished, so its count can still change.` : ""}` });
  out.push(...explainPlan(d, B, tf, done));
  const c = d.countdown;
  out.push({ title: "Countdown now (count to 13)", text: !c ? "No countdown is running. One starts when a setup reaches 9." :
    `${c.side === "buy" ? "Buy" : "Sell"} countdown at ${c.n} of 13. The next count needs a close at or ${c.side === "buy" ? `below ${f(B[n - 2].l)}, the low` : `above ${f(B[n - 2].h)}, the high`} two ${s}s before it.${c.n === 12 ? ` The 13 also needs a ${c.side === "buy" ? "low at or below" : "high at or above"} ${f(c.c8)}, the close of count 8.` : ""} It is cancelled if a whole ${s} trades ${c.side === "buy" ? "above" : "below"} ${f(c.tdst)} or a ${c.side === "buy" ? "sell" : "buy"} setup completes. A new ${c.side} setup restarts it only if it reaches 22 ${s}s, or if its price range is one to two times that of the ${c.side} setup before it.` });
  const waiting = c && d.marks.some(m => m.plus && m.i >= n - 40 && m.side === c.side);
  if (c?.n === 12 && waiting) out[out.length - 1].text += " A + on the chart marks a bar that met the first condition but not the second, so the 13 was put off.";
  const on = (i: number) => `${tf === "daily" ? "" : "the week of "}${day(B[i].d)}${i >= done ? ` (not final until the ${s} ends)` : ""}`, moved = (i: number) => signed((price / B[i].c - 1) * 100);
  const nine = d.events.findLast(e => e.name.endsWith("9"));
  if (nine) {
    const buy = nine.name.includes("buy");
    out.push({ title: "Last completed 9", text: `${nine.name} on ${on(nine.i)} at ${f(B[nine.i].c)}. Price has moved ${moved(nine.i)} since. ${nine.perfected != null
      ? `It is perfected${nine.perfected > nine.i ? `, since ${on(nine.perfected)}` : ""}: price went at least as ${buy ? "low as the lows" : "high as the highs"} of counts 6 and 7.` : `It is not perfected yet: price has still to reach the ${buy ? "lows" : "highs"} of counts 6 and 7, so a retest is common before a turn.`}` });
  }
  const t = lastThirteen(d, B);
  if (t && t.age <= 60) {
    const buy = t.side === "buy";
    out.push({ title: "Last completed 13", text: `DeMark ${t.side} 13 on ${on(t.i)} at ${f(B[t.i].c)}. Price has moved ${moved(t.i)} since. Its risk level is ${f(t.risk)}, one bar's range ${buy ? "below the lowest" : "above the highest"} point of the move. ${t.broken != null
      ? `Price closed ${buy ? "below" : "above"} it on ${on(t.broken)}, so the signal has failed.` : t.age > REACT ? `Price has not closed beyond it, but the turn is expected within ${REACT} ${s}s and ${t.age} have passed.` : `The signal stands while closes stay ${buy ? "above" : "below"} it. A turn is expected within ${REACT} ${s}s, and ${t.age} ${t.age === 1 ? "has" : "have"} passed.`}` });
  }
  const lv: string[] = [];
  if (d.tdstResistance != null) lv.push(`Resistance from the last buy setup is ${f(d.tdstResistance)}, and price is ${price > d.tdstResistance ? "above it, so that decline has been fully reversed" : "still below it"}.`);
  if (d.tdstSupport != null) lv.push(`Support from the last sell setup is ${f(d.tdstSupport)}, and price is ${price < d.tdstSupport ? "below it, so that rise has been fully reversed" : "still above it"}.`);
  if (lv.length) out.push({ title: "Key levels", text: lv.join(" ") });
  const rec = record.demark[tf] as Record<string, { n: number; excess: number; se: number } | undefined>;
  const line = (name: string) => {
    const r = rec[name]; if (!r) return "";
    const good = name.includes("buy") ? r.excess > 0 : r.excess < 0, clear = Math.abs(r.excess) > Math.max(1, 2 * r.se);
    return ` ${name.replace("DeMark b", "B").replace("DeMark s", "S")}: ${signed(r.excess)} (${r.n.toLocaleString("en-IN")} cases, ${!clear ? "no clear edge" : good ? "some edge" : "it has pointed the wrong way"}).`;
  };
  out.push({ title: "Past record", text: `Move over the next ${FOLLOWED[tf]} on ${tf} charts, compared with the average stock.${["DeMark buy 9", "DeMark buy 13", "DeMark sell 9", "DeMark sell 13"].map(line).join("")}${tf === "daily" ? ` Traded with a stop and a target, ${buyText("DeMark buy 9", "buy 9")} ${buyText("DeMark buy 13", "Buy 13")}` : ""} Use the counts as context, not as a reason to trade alone.` });
  return out.map(x => ({ ...x, text: x.text.replaceAll(" on the week of", " in the week of") }));
}
export type CountView = { heading: string; bias: "up" | "down"; trigger: number; invalidation: number; targets: number[]; /** Bars from the start of the count to today. */ bars: number; /** Edges of the usual pullback zone, to draw. */ zone: { price: number; label: string }[]; sections: Section[] };
type WaveRecord = { n: number; decided: number; reached: number; chance: number };
/** How often this kind of count was confirmed before it was cancelled, against the odds from the same distances. */
function waveRecord(c: Count, tf: Frame, done: boolean): string {
  if (done) return "The confirmation level has already been passed, so there is nothing left to measure for it.";
  const r = (record.waves[tf] as Record<string, WaveRecord | undefined>)[`${c.stage}|${c.bias}`];
  return recordText(r, c.bias, "the confirmation level", "the cancel level");
}
function recordText(r: WaveRecord | undefined, side: "up" | "down", good: string, bad: string): string {
  if (!r || r.decided < 100) return "Too few past cases to judge.";
  const noise = Math.max(5, 200 * Math.sqrt((r.reached / 100) * (1 - r.reached / 100) / r.decided)), gap = r.reached - r.chance;
  return `In ${r.decided.toLocaleString("en-IN")} past cases that were settled, price reached ${good} before ${bad} ${r.reached}% of the time. Chance alone would give about ${r.chance}%, so this reading has done ${gap > noise ? `somewhat better than chance${side === "up" ? ", helped by a rising market and by testing only companies that are worth over ₹500 crore today" : ""}` : gap < -noise ? "worse than chance" : "about the same as chance"}.`;
}
export function explainWaves(counts: Count[], B: Bar[], tf: Frame): CountView[] {
  const price = B[B.length - 1].c;
  return counts.map((c, k) => {
    const up = c.bias === "up", to = up ? "above" : "below", done = up ? price > c.trigger : price < c.trigger, end = c.points[c.points.length - 1].i;
    const best = B.slice(end).reduce((x, b) => (up ? Math.max(x, b.h) : Math.min(x, b.l)), price);
    const target = (x: number) => `${f(x)} (${(up ? best >= x : best <= x) ? "already reached" : signed((x / price - 1) * 100)})`;
    const wave3 = up && (c.stage === "wave 3 possible" || c.stage === "wave 3 started");
    const met = c.checks.filter(x => x.ok), weak = c.checks.length > 0 && met.length * 2 < c.checks.length;
    // After a very large fall, measured targets can land near or below zero. Those say nothing useful.
    const usable = c.targets.filter(x => x >= price * 0.4);
    const zone = countPullback(c, B);
    const name = (label: string) => label === "0" ? "Start" : label.endsWith("?") ? `Wave ${label.slice(0, -1)} so far` : `Wave ${label}`;
    return {
      heading: `${counts.length === 1 ? "Only count that fits" : k === 0 ? "Preferred" : "Alternative"}${weak ? " (weak fit)" : ""}: ${c.title}`,
      bias: c.bias, trigger: c.trigger, invalidation: c.invalidation, targets: usable, zone: zone && zone.state !== "past" ? zoneLines(zone, price, `wave ${zone.wave}`) : [], bars: B.length - c.points[0].i,
      sections: [
        { title: "How it is counted", text: c.points.map(p => `${name(p.label)} ${f(p.p)} (${day(B[p.i].d)})`).join(", ") + `. Swings of at least ${(c.swing * 100).toFixed(0)}% are counted${k === 0 && c.swing === (tf === "daily" ? DAILY_FINE : WEEKLY_FINE) ? ", because larger ones gave no count" : ""}.` },
        { title: "What it means", text: `This count points ${up ? "up" : "down"} from here. ${c.note}` },
        { title: "What confirms it", text: done ? `Price is already ${to} the confirmation level of ${f(c.trigger)}.` : `A close ${to} ${f(c.trigger)} (${signed((c.trigger / price - 1) * 100)}).` },
        { title: "Targets", text: usable.length ? `${usable.map(target).join(", then ")}.` : "None shown. The earlier wave is so large that a measured target would be more than 60% below the price." },
        { title: "What cancels it", text: `A move ${up ? "below" : "above"} ${f(c.invalidation)} (${signed((c.invalidation / price - 1) * 100)}).` },
        ...(zone ? explainPullback(zone, price, tf, c.stage === "wave 3 started", false) : []),
        ...(c.correction ? explainCorrection(c.correction, B, tf) : []),
        ...(c.checks.length ? [{ title: `Guidelines: ${met.length} of ${c.checks.length} met`, text: [...met, ...c.checks.filter(x => !x.ok)].map(x => x.text).join(" ") }] : []),
        { title: "Past record", text: `${waveRecord(c, tf, done)}${wave3 ? ` ${tf === "weekly" ? "Daily charts only: " : ""}${buyText("Elliott wave 3 entry", tf === "weekly" ? "buying the break above wave 1" : "Buying the break above wave 1")}` : ""}` },
      ],
    };
  });
}

type CorrectionRecord = { n: number; decided: number; reached: number; random: number };
const correctionRecord = (record as unknown as { corrections: Record<Frame, Record<string, CorrectionRecord | undefined>> }).corrections;
/** The A-B-C move after five waves: where it stands, the levels that follow from the waves already finished, and how such levels did before. `vague`: the start of the five is not known, so shares of it are left out. `five`: smaller swings also split this move into five. */
export function explainCorrection(c: Correction, B: Bar[], tf: Frame, vague = false, five = false): Section[] {
  const down = c.dir === "down", price = B[B.length - 1].c, past = down ? "below" : "above", back = down ? "above" : "below", move = down ? "fall" : "rise";
  const pt = (p: { i: number; p: number }) => `${f(p.p)} (${day(B[p.i].d)})`, away = (x: number) => signed((x / price - 1) * 100), share = c.back == null ? "" : `${(c.back * 100).toFixed(0)}%`;
  const reached = (x: number) => [c.a, c.c].some(p => p && (down ? p.p <= x : p.p >= x)), to = (x: number) => `${f(x)} (${reached(x) ? "already reached" : away(x)})`, near = (x: number) => x >= price * 0.4;
  const [z1, z2] = c.zone, zone = `${vague ? "" : near(z1) ? `The whole correction usually gives back 38% to 62% of the five waves: ${to(z1)} to ${near(z2) ? to(z2) : "a level more than 60% below the price"}. ` : ""}${near(c.four) ? `It often returns to the area of the earlier wave 4, which ended at ${to(c.four)}.` : ""}`.trim();
  // Only the waves that exist at this stage are read.
  const a = c.a!, w = c.b!, last = c.c!;
  const where = {
    A: () => `${c.a ? `Wave A ${c.dir} has so far reached ${pt(a)}.` : "Wave A has not started."} It has no usual length, so B and C get levels only after it ends.`,
    B: () => `Wave A ran from ${pt(c.from)} to ${pt(a)}. Wave B has so far come back to ${pt(w)}, ${share} of A.`,
    C: () => `Wave A ran from ${pt(c.from)} to ${pt(a)}. Wave B came back to ${pt(w)}, ${share} of A${c.flat ? ", which points to a flat (a sideways correction)" : c.back! > 0.786 ? ", more than the usual 38% to 79%" : ", which fits a zigzag (usual: 38% to 79%)"}. Wave C has so far reached ${pt(last)}.`,
    done: () => `The three waves look complete: A ${pt(a)}, B ${pt(w)}, C ${pt(last)}. C is ${(Math.abs(last.p - w.p) / Math.abs(a.p - c.from.p)).toFixed(2)} times A (often 0.618, 1 or 1.618).`,
  }[c.stage]();
  const targets = c.targets.filter(t => near(t.p)), extra = five && c.stage !== "A" ? ` Smaller swings also split this ${move} into five waves. If that is right, all of it is only wave A, and a B and C would still follow.` : "";
  const at = (x: number) => `${f(x)} (${away(x)})`, passed = (x: number) => (down ? last.p <= x : last.p >= x);
  const levels = {
    A: () => zone || "None shown. The usual levels are more than 60% below the price.",
    B: () => `${c.back! > 0.786 ? `Wave B has gone past its usual end, 38% to 79% of A. ${c.flat ? "This much points to a flat (a sideways correction)." : "At 90% or more it would be a flat."}` : `Wave B usually ends between ${at(c.bZone![0])} and ${at(c.bZone![1])}, 38% to 79% of A.`} Wave C is confirmed by a close ${past} ${at(a.p)}. ${zone}`,
    C: () => `${passed(a.p) ? "" : `Wave C is confirmed by a close ${past} the end of A at ${at(a.p)}. `}${targets.length ? `Wave C targets: ${targets.map(t => `${f(t.p)} (${passed(t.p) ? "already reached" : away(t.p)}) if C is ${t.k === 1 ? "as long as A" : `${t.k} times A`}`).join(", ")}. ` : ""}A close ${back} the end of B at ${at(w.p)} would mean that wave C is over or has not started. ${zone}`,
    done: () => `${(price - w.p) * (down ? 1 : -1) > 0 ? `Price is ${back} the end of B at ${at(w.p)}, which supports this.` : `A close ${back} the end of B at ${at(w.p)} would support this.`} A move ${past} ${at(last.p)} would mean that the correction is not finished. A larger correction can also follow, with these three waves as its first part.`,
  }[c.stage]().trim();
  const r = correctionRecord[tf], side = down ? "after a rise" : "after a fall", cases = c.stage === "C" ? targets.map(t => ({ key: `C ${t.k}|${c.dir}`, name: t.k === 1 ? "C as long as A" : `C at ${t.k} times A` })) : c.stage === "A" && !vague ? [{ key: `zone 0.382|${c.dir}`, name: "the 38% level" }, { key: `zone 0.618|${c.dir}`, name: "the 62% level" }] : [];
  const lines = cases.map(x => ({ ...x, r: r[x.key] })).filter(x => x.r && x.r.decided >= 100).map(x => `${x.name} ${x.r!.reached}% of the time (random days with the same distances: ${x.r!.random}%; ${x.r!.decided.toLocaleString("en-IN")} cases)`);
  return [
    { title: "A-B-C correction", text: `${where}${extra}` },
    { title: "Correction levels", text: `${levels}${c.stage === "done" ? "" : ` A move ${back} ${f(c.from.p)} (${away(c.from.p)}) would mean that wave 5 is still running${c.stage === "A" ? "" : ", or that this is an expanded flat"}.`}` },
    ...(lines.length ? [{ title: "Record of the correction levels", text: `On ${tf} charts ${side}, before price passed the end of wave 5 and within about a year, it reached ${lines.join(", ")}. Use the levels as a map, not as a forecast.` }] : []),
  ];
}
type PullbackRecord = { decided: number; reached: number; random: number };
const pullbackRecord = (record as unknown as { pullbacks: Record<Frame, Record<string, PullbackRecord | undefined>> }).pullbacks;
/** Edges of a pullback zone to draw. An edge at the limit is left out, because that price has its own line. */
export const zoneLines = (z: Pullback, price: number, name: string) => z.zone.map((p, k) => ({ price: p, label: `${name}: ${(z.shares[k] * 100).toFixed(0)}% back` })).filter(l => l.price >= price * 0.4 && Math.abs(l.price / z.limit - 1) > 1e-6);
/** Where wave 2 or wave 4 usually ends. `open`: the wave before it may still be running. `big`: wave names carry brackets. */
export function explainPullback(z: Pullback, price: number, tf: Frame, open: boolean, big: boolean): Section[] {
  const n = (k: number) => `wave ${big ? `(${k})` : k}`, N = (k: number) => n(k).replace("w", "W"), down = z.dir === "down", past = down ? "above" : "below", under = down ? "below" : "above", before = n(z.wave - 1);
  const away = (x: number) => `${f(x)} (${signed((x / price - 1) * 100)})`, share = z.shares.map(x => `${(x * 100).toFixed(0)}%`), near = (x: number) => x >= price * 0.4;
  const range = near(z.zone[0]) ? `${away(z.zone[0])} and ${near(z.zone[1]) ? away(z.zone[1]) : "a level more than 60% below the price"}` : null, size = `${share[0]} to ${share[1]} of ${before}`;
  const where = !range ? "None shown. The usual levels are more than 60% below the price."
    : z.state === "ahead" ? `${open ? `If ${before} has ended at ${f(z.from.p)}, ${n(z.wave)}` : N(z.wave)} would usually ${down ? "fall" : "rise"} to between ${range}, which is ${size}.`
    : z.state === "inside" ? `Price has reached the usual zone for ${n(z.wave)}, between ${range}, which is ${size}.` : `${N(z.wave)} has gone past its usual zone, between ${range}, which is ${size}.`;
  const next = z.next && z.next.every(near) ? [...z.next].sort((x, y) => x - y) : null;
  const text = [where, range && `It may not go ${under} the ${z.wave === 2 ? "start" : "end"} of ${n(1)} at ${away(z.limit)}.`,
    range && next && `If it ends in that zone, the first usual target for ${n(z.wave + 1)} would be ${f(next[0])} to ${f(next[1])}.`,
    range && open && `A move ${past} ${f(z.from.p)} first would mean that ${before} is still running, and the zone would move with it.`].filter(Boolean).join(" ");
  const r = pullbackRecord[tf], a = r[`wave ${z.wave}|${z.dir}`], t = r[`wave ${z.wave} turn|${z.dir}`], ok = (x?: PullbackRecord): x is PullbackRecord => !!x && x.decided >= 100;
  const lines = [z.state === "ahead" && ok(a) && `price reached the near edge of this zone before passing the end of ${before} ${a.reached}% of the time (random days with the same distances: ${a.random}%; ${a.decided.toLocaleString("en-IN")} cases)`,
    ok(t) && `${z.state === "ahead" ? "once there, it" : "once price had reached this zone, it"} passed the end of ${before} before the limit ${t.reached}% of the time (random: ${t.random}%)`].filter(x => !!x);
  return [{ title: `Where ${n(z.wave)} usually ends`, text }, ...(range && lines.length && z.state !== "past" ? [{ title: `Record of the ${n(z.wave)} zone`, text: `In past bigger counts on ${tf} charts, ${lines.join(", and ")}. Use the zone as a map, not as a forecast.` }] : [])];
}
/** What kind of correction or five a split is. `from` is the price it starts at. */
function shapeText(l: Legs, from?: number): string {
  switch (l.form) {
    case "zigzag": return "a zigzag, the usual sharp correction";
    case "regular flat": return "a regular flat, a sideways correction in which b gives back almost all of a";
    case "expanded flat": return "an expanded flat: b went past the end of wave (1), then c went past a";
    case "wxy": return "a double correction (W-X-Y), because the last leg itself has only three parts";
    case "wxyxz": return "a triple correction (W-X-Y-X-Z), which is rare, so treat it with care";
    case "triangle": return `${/^[ae]/.test(l.triangle!) ? "an" : "a"} ${l.triangle} triangle, which usually comes just before the last move of a trend`;
    case "diagonal": return "an overlapping wedge called a diagonal, which is weaker evidence than a normal five";
    case "expanding diagonal": return "an expanding diagonal, a rare wedge that is weak evidence of a five";
    default: {
      const k = from == null ? null : extended([from, ...l.points.map(p => p.p)].map(Math.log)) /* lengths as shares of price */;
      return k ? `wave ${l.points[k - 1].label} is extended, at 1.6 times the next longest or more` : "no wave is clearly extended";
    }
  }
}
export type BigView = { heading: string; sections: Section[] };
/** Wave (3) has to be an impulse. Any other shape is stated, because it weakens the count. */
/** Names waves i, iii and v of a five that do not split into five themselves, as each should. */
function unsplit(l: Legs, from: Point, B: Bar[]): string {
  if (l.kind !== "five" || l.form !== "impulse") return "";
  const q = [from, ...l.points], bad = [1, 3, 5].filter(k => split(B, q[k - 1], q[k]).kind !== "five").map(k => ["i", "iii", "v"][(k - 1) / 2]);
  return bad.length ? ` Waves i, iii and v should each split into five as well, but ${bad.length > 1 ? `${bad.slice(0, -1).join(", ")} and ${bad.at(-1)} do` : `${bad[0]} does`} not clearly do so here.` : "";
}
function insideThree(b: Big, B: Bar[]): string {
  const l = b.insideThree, list = l.points.map(p => `${p.label} ${f(p.p)}`).join(", "), open = b.stage === "wave 3", other = `${open ? "Either wave (3) is unfinished, or the" : "The"} move ${open ? "is" : "could instead be"} the last leg of a three-part correction (A-B-C), which weakens this count.`;
  if (l.kind === "five" && l.form === "impulse") return `Wave (3) splits into five smaller waves that pass the rules (${list}), which supports the count.${unsplit(l, b.two!, B)}${open ? " It may be close to its end." : ""}`;
  if (l.kind === "five") return `Wave (3) has to be a clean five-wave move (an impulse). Its swings${open ? " so far" : ""} overlap and read as a diagonal (${list}), a shape that belongs in wave 5 or C. ${other}`;
  return `Wave (3) has to be a clean five-wave move (an impulse), and its swings do not form one${open ? " so far" : ""}. ${other}`;
}
/** The largest count on the chart, in words. */
export function explainBig(b: Big, B: Bar[], tf: Frame, nested?: Nested, fix: ReturnType<typeof bigCorrection> = null, vague = false, zone: Pullback | null = null): BigView {
  const view = describeBig(b, B, tf);
  if (zone) view.sections.splice(view.sections.findIndex(s => s.title === "Where it is now") + 1, 0, ...explainPullback(zone, B[B.length - 1].c, tf, b.stage === "wave 1" || b.stage === "wave 3", true));
  if (fix) {
    const { c, before } = fix, five = c.dir === "down" ? "up" : "down";
    if (before && b.stage === "turning") view.heading = `Five waves ${five} may be complete; an A-B-C correction would come next`;
    if (before && b.stage === "wave 1") view.heading = `Five waves ${five} look complete; wave A ${c.dir} may be under way`;
    view.sections.splice(view.sections.findIndex(s => s.title === "Where it is now") + 1, 0, ...explainCorrection(c, B, tf, vague, !before && b.insideTwo.kind === "five"));
  }
  // While wave A may still be running, three parts inside it do not mean that the correction has ended.
  if (fix && !fix.before && fix.c.stage === "A" && b.insideTwo.kind === "three") {
    const s = view.sections.find(s => s.title === "Inside wave (2)"); if (s) s.text += " They may be only the inside of wave A, so this alone does not show that wave (2) has ended.";
  }
  if (!nested) return view;
  const { fit, wave, at, five } = nested, end = at ? `the end of weekly wave ${wave} at ${f(at.p)} (${day(B[at.i].d)})` : "";
  // The same turn with another wave number: the two charts disagree on how far the move has come. A daily count that starts there is a smaller part of the weekly wave, so its own numbers are right.
  const mine = !at ? null : b.four?.i === at.i ? "(4)" : b.two?.i === at.i ? "(2)" : null, other = mine !== wave ? mine : null;
  view.sections.unshift({ title: "Fit with the weekly count", text: {
    fits: other ? `Partly. Both counts turn at ${f(at!.p)} (${day(B[at!.i].d)}) and point ${b.dir}, but the weekly chart numbers that turn wave ${wave} and this one wave ${other}. ${other === "(4)" ? "The weekly count expects a wave (3) next, and this one only a last wave (5)" : "The weekly count expects only a last wave (5) next, and this one a wave (3)"}, so their targets differ. Give the further targets less weight.` : `Fits. This count includes ${end}, so it reads as part of the weekly move.${b.dir === nested.week ? "" : ` It points ${b.dir} because weekly wave ${wave} may still be running.`}`,
    refitted: `Fits. This count was chosen because it starts from ${b.origin.i === at?.i ? end : `${f(b.origin.p)} (${day(B[b.origin.i].d)}), where weekly wave ${wave} seems to have ended after moving sideways from ${f(at?.p ?? 0)}`}. Read alone, the daily chart would favour a different count.`,
    conflict: `Does not fit. ${five ? `The move into ${f(at!.p)} has five waves, and a correction does not end after only five, so weekly wave ${wave} may not be finished.` : `No valid daily count starts from ${end}.`} Give both counts less weight until price settles it.`,
    unclear: "The weekly chart has no clear finished correction to fit into, so this count is read from the daily chart alone.",
  }[fit] });
  return view;
}
function describeBig(b: Big, B: Bar[], tf: Frame): BigView {
  const up = b.dir === "up", price = B[B.length - 1].c, past = up ? "above" : "below", under = up ? "below" : "above", move = up ? "rise" : "fall", before = up ? "fall" : "rise";
  const pt = (p: { i: number; p: number }) => `${f(p.p)} (${day(B[p.i].d)})`, away = (x: number) => signed((x / price - 1) * 100), list = (l: Legs) => l.points.map(p => `${p.label} ${f(p.p)}`).join(", "), shape = (l: Legs) => shapeText(l);
  const usable = b.targets.filter(x => x >= price * 0.4), out: Section[] = [], heading = {
    turning: `The ${before} has not clearly ended`, "wave 1": `Wave (1) ${b.dir} may still be running`, "wave 2": `Wave (1) ${b.dir} done; wave (2) still forming`,
    "wave 3 possible": `Waves (1) and (2) ${b.dir} look done; wave (3) needs confirmation`, "wave 3": `Wave (3) ${b.dir} may be under way`, "wave 4": `Waves (1) to (3) ${b.dir} look done; wave (4) still forming`, "wave 5 possible": `Wave (4) may be done; wave (5) ${b.dir} needs confirmation`, deep: `The ${move} has mostly been given back`,
  }[b.stage];
  if (b.four) {
    const usual = b.back <= 0.55 ? "" : ", which is deep for a wave (4)";
    out.push({ title: "The larger move", text: `From ${pt(b.start)}, wave (1) ran to ${pt(b.one!)}, wave (2) to ${pt(b.two!)} and wave (3) to ${pt(b.three!)}. Wave (3) is longer than wave (1), and the move since then has stayed out of wave (1), so the rules allow a fifth wave.` });
    out.push({ title: "Where it is now", text: `Wave (4) ${b.stage === "wave 4" ? "has so far reached" : "may have ended at"} ${pt(b.four)}, giving back ${(b.back * 100).toFixed(0)}% of wave (3)${usual}.` });
    out.push({ title: "Inside the waves", text: `${insideThree(b, B)}${b.insideFour.kind === "three" ? ` Wave (4) reads as ${list(b.insideFour)}: ${shape(b.insideFour)}.` : ""}` });
    out.push({ title: "Levels to watch", text: [b.first != null && `First confirmation: a close ${past} ${f(b.first)} (${away(b.first)}).`, `Full confirmation: a close ${past} the wave (3) end at ${f(b.confirm!)} (${away(b.confirm!)}).`, `Warning: a move ${under} ${f(b.warning!)} (${away(b.warning!)}), which would mean wave (4) is not finished.`, `Count fails: a move ${under} the wave (1) end at ${f(b.invalid)} (${away(b.invalid)}).`].filter(Boolean).join(" ") });
    const base = b.by === "wave 4" ? b.confirm! : b.one!.p, from = b.by === "wave 4" ? b.four.p : b.start.p, by = b.by === "wave 4" ? "wave (4)" : "wave (1)";
    out.push({ title: "Targets if confirmed", text: usable.length ? `${usable.map(t => { const k = Math.abs(t - b.four!.p) / Math.abs(base - from); return `${f(t)} (${(up ? b.best >= t : b.best <= t) ? "already reached" : away(t)}) if wave (5) is ${Math.abs(k - 1) < 0.01 ? "as long as" : `${k.toFixed(3)} times`} ${by}`; }).join(", and ")}. ${b.by === "wave 4" ? "Wave (1) is too small to measure by here, so these use the usual least size of wave (5). " : ""}These move if wave (4) goes further.` : "None shown. A measured target would be more than 60% below the price." });
    const five = pullbackRecord[tf][`wave 5 by ${b.by}|${b.dir}`];
    if (usable.length && five && five.decided >= 100) out.push({ title: "Record of the wave (5) targets", text: `In past counts on ${tf} charts, price reached the next target before the count failed ${five.reached}% of the time (random days with the same distances: ${five.random}%; ${five.decided.toLocaleString("en-IN")} cases).` });
    out.push({ title: "Past record", text: recordText((record.waves.big[tf] as Record<string, WaveRecord | undefined>)[`${b.stage}|${b.dir}`], b.dir, "full confirmation", "the level where the count fails") });
    return { heading, sections: out };
  }
  if (b.trend && b.three) out.push({ title: "The larger move", text: `The largest move on this chart, from ${pt(b.start)} to ${pt(b.three)}, has three legs and has not had a real pullback yet. It is read as waves (1) to (3), because wave (2) held the start of wave (1), wave (3) is longer than wave (1), and price has passed every earlier ${up ? "high" : "low"} in this price history.` });
  else if (b.trend) out.push({ title: "The larger move", text: `The largest move on this chart, from ${pt(b.start)} to ${pt(b.one!)}, splits into five waves that pass the rules. It is therefore read as wave (1) itself, not as a correction.` });
  else out.push({ title: "The move before", text: `Price went from ${pt(b.start)} to ${pt(b.origin)}, a ${before} of ${Math.abs(b.priorPct * 100).toFixed(0)}%. ${b.prior.kind === "three" ? `It splits into ${b.prior.points.length === 5 ? "five overlapping" : "three"} waves (${list(b.prior)}): ${shape(b.prior)}.` : b.prior.kind === "five" ? `It splits into five waves (${list(b.prior)}), the shape of a full trend move. The ${move} since then could therefore be only a correction.` : "It does not split into a clear three or five waves."}` });
  if (!b.one) {
    out.push({ title: "Where it is now", text: `No clear wave (1) ${b.dir} stands out yet, so there is no larger count to follow.` });
    out.push({ title: "Levels to watch", text: `A move ${under} ${f(b.origin.p)} (${away(b.origin.p)}) would extend the earlier ${before}.${b.hurdle != null ? ` The first sign of a turn is a close ${past} ${f(b.hurdle)} (${away(b.hurdle)}), the last swing ${up ? "high" : "low"} of that ${before}.` : ""}` });
    return { heading, sections: out };
  }
  const gave = `gave back ${(b.back * 100).toFixed(0)}% of wave (1)`;
  out.push({ title: "Where it is now", text: `Wave (1) ran from ${pt(b.origin)} to ${pt(b.one)}. ${!b.two ? "There has been no real pullback yet." : `Wave (2) ${b.stage === "wave 2" || b.stage === "deep" ? "has so far reached" : "ended at"} ${pt(b.two)} and ${gave}${b.stage === "deep" ? ". That is more than the usual 38% to 79%, so this count is weak" : b.back < 0.382 ? ", less than the usual 38% to 79%" : " (usual: 38% to 79%)"}.`}${b.three ? ` Price has since passed wave (1) and reached ${pt(b.three)}.` : ""}` });
  out.push({ title: "Inside wave (1)", text: b.insideOne.kind === "five" ? `It splits into five smaller waves that pass the rules (${list(b.insideOne)}): ${shapeText(b.insideOne, b.origin.p)}. This supports the count.${unsplit(b.insideOne, b.origin, B)}`
    : b.insideOne.kind === "three" ? `It splits into only ${b.insideOne.points.length === 5 ? "a triple correction" : "three smaller waves"} (${list(b.insideOne)}), not a valid five. The ${move} could therefore be a three-part correction, which makes wave (3) less certain.` : "Its smaller swings do not form a valid five waves, which makes wave (3) less certain." });
  if (b.two) out.push({ title: "Inside wave (2)", text: b.insideTwo.kind === "three" ? `It splits into ${b.insideTwo.points.length === 5 ? "five overlapping" : "three"} smaller waves (${list(b.insideTwo)}): ${shape(b.insideTwo)}.` : b.insideTwo.kind === "five" ? `It splits into five smaller waves (${list(b.insideTwo)}). ${b.three ? "A correction should not have five, which weakens this count." : "A correction rarely stops after five, so it may go further."}` : "Its smaller swings do not split clearly." });
  if (b.three) out.push({ title: "Inside wave (3)", text: insideThree(b, B) });
  const other = [b.trend && b.three && `The same three legs can be a correction: A ${f(b.one!.p)}, B ${f(b.two!.p)}, C ${f(b.three.p)}. That would fit only inside a larger ${up ? "fall" : "rise"} that this price history does not show.`,
    b.running && `Wave (1) may have ended earlier, at ${f(b.running[0].p)}, with a running flat after it (a ${f(b.running[1].p)}, b ${f(b.running[2].p)}, c ${f(b.running[3].p)}). Running flats are rare.`,
    b.truncated && `The ${move} can also be five waves with a truncated fifth (${b.truncated.slice(1).map(p => `${p.label} ${f(p.p)}`).join(", ")}). Truncation is rare.`].filter(Boolean);
  if (other.length) out.push({ title: "Other valid readings", text: other.join(" ") });
  const near = [b.turn != null && { at: b.turn, text: `First sign that wave (3) has ended: a close ${under} ${f(b.turn)} (${away(b.turn)}), its last swing ${up ? "low" : "high"}.` }, b.first != null && { at: b.first, text: `First confirmation: a close ${past} ${f(b.first)} (${away(b.first)}).` }, b.hurdle != null && b.hurdle !== b.first && { at: b.hurdle, text: `Next hurdle: a close ${past} ${f(b.hurdle)} (${away(b.hurdle)}), the last swing ${up ? "high" : "low"} of the ${b.trend ? "pullback" : `earlier ${before}`}.` }].filter(x => !!x).sort((x, y) => Math.abs(x.at - price) - Math.abs(y.at - price)).map(x => x.text);
  const levels = [...near, b.confirm != null && (b.stage === "wave 3" ? `Wave (1) end, already passed: ${f(b.confirm)} (${away(b.confirm)}). Once wave (3) ends, a move ${under} it would rule this count out, because wave (4) has to stay out of wave (1).` : `Full confirmation: a close ${past} the wave (1) end at ${f(b.confirm)} (${away(b.confirm)}).`),
    b.warning != null && `Warning: a move ${under} ${f(b.warning)} (${away(b.warning)}), ${b.warning === b.two?.p ? "which would mean wave (2) is not finished" : "the last swing inside wave (1)"}.`, `Count fails: a move ${under} ${f(b.invalid)} (${away(b.invalid)}).`];
  out.push({ title: "Levels to watch", text: levels.filter(Boolean).join(" ") });
  if (b.targets.length) out.push({ title: b.stage === "wave 3" ? "Targets for wave (3)" : "Targets if confirmed", text: usable.length ? `${usable.map((t, k) => `${f(t)} (${(up ? b.best >= t : b.best <= t) ? "already reached" : away(t)}) if wave (3) is ${k ? "1.618 times" : "as long as"} wave (1)`).join(", and ")}.` : "None shown. Wave (1) is so large that a measured target would be more than 60% below the price." });
  const r = (record.waves.big[tf] as Record<string, WaveRecord | undefined>)[`${b.stage}|${b.dir}`];
  const running = record.waves.running[tf] as Record<string, WaveRecord | undefined>;
  if (b.stage === "wave 3" && b.trend) out.push({ title: "Past record", text: recordText(running[b.dir], b.dir, `a new ${up ? "high" : "low"}`, "the wave (1) end") });
  if (b.stage !== "wave 1" && b.stage !== "wave 3") out.push({ title: "Past record", text: recordText(r, b.dir, "full confirmation", "the level where the count fails") });
  return { heading, sections: out };
}
