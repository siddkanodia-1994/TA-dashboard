import type { Bar } from "./engine/indicators";
import { divergences, rsiEvents, rsiRange, spells, trendlines, Divergence, Kind, Status, RsiEvent, WAIT } from "./engine/rsi";
import { rupees as f, day, span, signed, Frame, Section, FOLLOWED, FEW } from "./explain";
import record from "./record.json";
// Turns the RSI engine's findings into the RSI view: what to draw, and plain-language text built only from computed values.
type DivRecord = { n: number; triggered: number; hit1: number; hit2: number; randomHit1: number; randomHit2: number; excess: number; se: number };
type EventRecord = { n: number; excess: number; se: number };
/** `held` is the share of divergences seen on their first bar that then lasted the bars needed to confirm. */
type Tables = { held: number; divergences: Record<string, DivRecord | undefined>; events: Record<string, EventRecord | undefined> };
const REC = record.rsi as unknown as Record<Frame, Tables>;
const LOOK = 120, KEEP = 8;

const MEANING: Record<Kind, string> = {
  "Regular bullish": "Price closed at a lower low but RSI made a higher low, so the second push down had less force. It warns that a decline may be tiring and can come before a bounce or a reversal.",
  "Hidden bullish": "Price held a higher low while RSI dropped to a lower low. Momentum has cooled more than price has, which often happens in a pullback inside an uptrend. It points to the rise continuing.",
  "Regular bearish": "Price closed at a higher high but RSI made a lower high, so the second push up had less force. It warns that a rise may be tiring and can come before a pause or a reversal.",
  "Hidden bearish": "Price stopped at a lower high while RSI climbed to a higher high. Momentum recovered more than price did, which often happens in a bounce inside a downtrend. It points to the decline continuing.",
};
const LABEL: Record<Status, string> = {
  forming: "forming", waiting: "confirmed", triggered: "triggered", "target 1 reached": "target 1 reached", "target 2 reached": "target 2 reached",
  stopped: "stopped out", cancelled: "cancelled", expired: "expired",
};
/** Weekly bars are dated by week, so "on the week of" becomes "in the week of". */
const weekly = (a: Section[]) => a.map(s => ({ ...s, text: s.text.replaceAll(" on the week of", " in the week of") }));
const count = (n: number) => n.toLocaleString("en-IN");
/** Percent move against the average stock, in words. Under 1 point or two standard errors counts as noise. */
function edge(r: EventRecord, side: RsiEvent["side"]) {
  const clear = Math.abs(r.excess) > Math.max(1, 2 * r.se), good = side === "up" ? r.excess > 0 : r.excess < 0;
  return !clear ? "no clear edge" : side === "flat" ? (r.excess > 0 ? "stocks tended to do better afterwards" : "stocks tended to do worse afterwards") : good ? "some edge" : "it has pointed the wrong way";
}
function explain(d: Divergence, B: Bar[], s200: number, tf: Frame): Section[] {
  const n = B.length, price = B[n - 1].c, up = d.side === "up", s = span(tf), away = (x: number) => signed((x / price - 1) * 100);
  const beyond = up ? "above" : "below", against = up ? "below" : "above", on = (i: number) => `${tf === "daily" ? "" : "the week of "}${day(B[i].d)}`;
  const word = up ? "low" : "high", regular = d.kind.startsWith("Regular"), live = d.ended == null;
  const held = n - 1 - d.b.i, trend = Number.isFinite(s200) ? (price > s200 ? "above" : "below") : null;
  const withTrend = trend && (trend === "above") === up;
  const status: Record<Status, string> = {
    forming: `Still forming. The latest ${word} has held for ${held} of the 5 ${s}s needed, so this divergence can still disappear. Only ${REC[tf].held}% of those seen on their first ${s} went on to confirm.`,
    waiting: `Confirmed: the second ${word} held for 5 ${s}s. The trade trigger is a close ${beyond} ${f(d.trigger)}, which has not happened yet.`,
    triggered: `Triggered. Price closed ${beyond} ${f(d.trigger)} on ${on(d.triggered ?? 0)} and is now ${f(price)}.${(price - d.trigger) * (up ? 1 : -1) < 0 ? ` It has slipped back ${against} the trigger, which weakens the signal.` : ""}`,
    "target 1 reached": `Triggered on ${on(d.triggered ?? 0)}, and target 1 has been reached.${live ? " Target 2 is still open." : " The 60-bar limit then passed before target 2."}`,
    "target 2 reached": `Complete. It triggered on ${on(d.triggered ?? 0)} and reached target 2 on ${on(d.ended ?? 0)}.`,
    stopped: `Failed. It triggered on ${on(d.triggered ?? 0)}${d.hit1 ? ", reached target 1," : ""} and then hit the stop on ${on(d.ended ?? 0)}.`,
    cancelled: `Cancelled. Price moved ${against} ${f(d.stop)} on ${on(d.ended ?? 0)}, before the trigger.`,
    expired: d.triggered == null ? `Expired. Price did not close ${beyond} the trigger within ${WAIT} ${s}s of confirmation.` : `Expired. Neither target nor the stop was reached within 60 ${s}s of the trigger.`,
  };
  const r = REC[tf].divergences[d.kind], gap = r ? r.hit1 - r.randomHit1 : 0;
  const noise = r ? Math.max(4, 200 * Math.sqrt((r.hit1 / 100) * (1 - r.hit1 / 100) / Math.max(1, (r.n * r.triggered) / 100))) : 0;
  return weekly([
    { title: "What it means", text: MEANING[d.kind] },
    { title: "Why it qualifies here", text: `Between ${on(d.a.i)} and ${on(d.b.i)}, the closing ${word} went from ${f(d.a.c)} to ${f(d.b.c)} (${signed((d.b.c / d.a.c - 1) * 100)}), while RSI went from ${d.a.r.toFixed(1)} to ${d.b.r.toFixed(1)} (${signed(d.b.r - d.a.r).replace("%", "")} points).` },
    { title: "Status", text: status[d.status] },
    ...(trend ? [{ title: "Trend check", text: `Price is ${trend} its 200-${s} average, so this ${up ? "bullish" : "bearish"} signal is ${withTrend ? "with" : "against"} the long-term trend. ${regular ? (withTrend ? "A regular divergence in that direction often marks the end of a counter-move." : "Turning against the trend is harder, so the trigger matters more.") : withTrend ? "That is where hidden divergence is meant to be used." : "Hidden divergence is a trend-following signal, so it is weaker here."}` }] : []),
    { title: "Trade levels", text: `Trigger: a close ${beyond} ${f(d.trigger)}${live ? ` (${away(d.trigger)})` : ""}, the ${up ? "highest" : "lowest"} close between the two points. Stop: ${f(d.stop)}${live ? ` (${away(d.stop)})` : ""}, the extreme price around the second ${word}. Target 1 is ${f(d.targets[0])}${live ? ` (${away(d.targets[0])})` : ""} and target 2 is ${f(d.targets[1])}${live ? ` (${away(d.targets[1])})` : ""}, which are 1 and 2 times the distance from trigger to stop. These multiples are this dashboard's own rule, not an RSI method.` },
    { title: "Past record", text: (!r ? "Too few past cases to test." :
      `${(r.n * r.triggered) / 100 < FEW ? "Few cases, so read this loosely. " : ""}Of ${count(r.n)} confirmed cases on ${tf} charts, ${r.triggered}% went on to trigger. Of those, ${r.hit1}% reached target 1 and ${r.hit2}% reached target 2 within ${FOLLOWED[tf]}, before the stop. Random days with the same distances managed ${r.randomHit1}% and ${r.randomHit2}%, so this signal has done ${gap > noise ? "somewhat better than" : gap < -noise ? "worse than" : "about the same as"} chance.`) },
  ]);
}
function overview(B: Bar[], r: number[], tf: Frame): Section[] {
  const n = r.length, now = r[n - 1], s = span(tf), on = (i: number) => `${tf === "daily" ? "" : "the week of "}${day(B[i].d)}`, plural = (k: number) => `${k} ${s}${k === 1 ? "" : "s"}`;
  if (!Number.isFinite(now)) return [{ title: "RSI now", text: "There is too little history to calculate RSI." }];
  const out: Section[] = [], back = r[n - 6], move = now - back;
  out.push({ title: "RSI now", text: `RSI is ${now.toFixed(1)}, ${now > 70 ? "in overbought territory" : now < 30 ? "in oversold territory" : now > 50 ? "above the 50 midline, so gains have outweighed losses" : now < 50 ? "below the 50 midline, so losses have outweighed gains" : "exactly at the midline"}. ${Number.isFinite(back) ? `It has ${Math.abs(move) < 1 ? "barely moved" : `${move > 0 ? "risen" : "fallen"} ${Math.abs(move).toFixed(1)} points`} over the last 5 ${s}s.` : ""}` });
  const g = rsiRange(r);
  if (g) out.push({ title: "RSI range (60 bars)", text: `RSI has moved between ${g.low.toFixed(0)} and ${g.high.toFixed(0)}. ${g.range === "bull" ? "That is a bull range: pullbacks are holding above 40 and rallies reach 70. In this state, 40 to 50 tends to act as support and a reading above 70 shows strength more than danger." : g.range === "bear" ? "That is a bear range: bounces are stopping under 60 and declines reach 30. In this state, 50 to 60 tends to act as resistance and a reading below 30 is not a buy signal by itself." : "That is neither a bull range (holds 40, reaches 70) nor a bear range (stays under 60, reaches 30), so RSI gives no clear trend message."}` });
  const sp = spells(r), past = sp.last && `The last ${sp.now ? "finished " : ""}spell was ${sp.last.side}, ending ${on(sp.last.to)} after ${plural(sp.last.to - sp.last.from + 1)} with an extreme of ${sp.last.extreme.toFixed(0)}.`;
  out.push({ title: "Overbought and oversold", text: `${sp.now ? `RSI has been ${sp.now.side} for ${plural(sp.now.to - sp.now.from + 1)}, with an extreme of ${sp.now.extreme.toFixed(0)}.` : "RSI is between 30 and 70, so it is neither."} ${past ?? ""}`.trim() });
  let k = n - 1; while (k > 15 && (r[k] > 50) === (now > 50)) k--;
  if (k > 15) out.push({ title: "50 line", text: `RSI has been ${now > 50 ? "above" : "at or below"} 50 for ${plural(n - 1 - k)}, since ${on(k + 1)}.` });
  return out;
}
export function rsiStudy(B: Bar[], r: number[], tf: Frame, done = B.length) {
  const n = B.length, price = B[n - 1].c, s200 = n >= 200 ? B.slice(-200).reduce((s, b) => s + b.c, 0) / 200 : NaN;
  const list = divergences(B, r, done).filter(d => d.b.i >= n - LOOK).reverse().slice(0, KEEP).map(d => ({
    key: `${d.kind}|${B[d.b.i].d}`, kind: d.kind, side: d.side, stage: LABEL[d.status], live: d.ended == null, hit1: d.hit1, date: B[d.b.i].d,
    trigger: d.trigger, stop: d.stop, targets: d.targets, upside: d.targets.map(t => (t / price - 1) * 100), bars: n - 1 - d.a.i,
    points: [d.a, d.b].map(p => ({ time: B[p.i].d, price: p.c, rsi: p.r })), fired: d.triggered == null ? null : B[d.triggered].d,
    explain: explain(d, B, s200, tf),
  }));
  const t = trendlines(r).filter(x => (x.broken ?? n - 1) >= n - 20 && (x.broken != null || x.b.i >= n - 1 - WAIT)).at(-1);
  const end = t ? t.broken ?? n - 1 : 0, sections = overview(B, r, tf);
  if (t) sections.push({ title: "RSI trendline", text: t.broken == null
    ? `RSI is still ${t.side === "up" ? "below a falling line through its last two highs" : "above a rising line through its last two lows"}. A move ${t.side === "up" ? "above" : "below"} ${(t.a.r + t.slope * (end - t.a.i)).toFixed(0)} would break it, and RSI sometimes breaks its line before price does.`
    : `RSI broke ${t.side === "up" ? "above its falling" : "below its rising"} trendline on ${tf === "daily" ? "" : "the week of "}${day(B[t.broken].d)}, an early sign that momentum is turning ${t.side}.` });
  const events = rsiEvents(r).filter(e => e.i >= n - LOOK / 2).reverse().map(e => {
    const x = REC[tf].events[e.name];
    return { name: e.name, side: e.side, date: B[e.i].d, provisional: e.i >= done, record: !x ? "Too few cases to test" : `${count(x.n)} cases; next ${tf === "daily" ? "60 days" : "26 weeks"} ${signed(x.excess)} vs average stock: ${edge(x, e.side)}` };
  });
  return { list, sections: weekly(sections), events, trendline: t ? [t.a.i, end].map(i => ({ time: B[i].d, value: t.a.r + t.slope * (i - t.a.i) })) : [] };
}
