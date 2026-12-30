import type { Bar } from "./engine/indicators";
import { atrSeries } from "./engine/indicators";
import { pivots } from "./engine/elliott";
import { FIXED, percent } from "./turn-sizes";
import { lookBars, lookText } from "./look-back";
import { zones, zoneEvents, structure, flipped, listed, CHART, DAILY_ZONES, WEEKLY_ZONES, MONTHLY_ZONES, EventName, Zone } from "./engine/zones";
import { rupees as f, day, span, signed, Frame, Section, FOLLOWED } from "./explain";
import record from "./record.json";
// Turns the zone engine's findings into the "Support and resistance" and "Price action" text and the bands on the chart.
type HoldRecord = { n: number; reached: number; held: number; random: number };
type EventRecord = { n: number; right: number; random: number };
const REC = record.zones as unknown as Record<Frame, { hold: Record<"support" | "resistance", HoldRecord>; events: Record<string, EventRecord | undefined> }>;
const RECENT = 20, EVENTS = 4;
export type ZoneView = { lo: number; hi: number; role: "support" | "resistance" | "at price"; touches: { time: string; value: number }[]; /** Average price of all its turns, drawn when the page shows single lines. */ average: number; /** Price of the latest turn, and the number of turns. */ turn: number; turns: number; text: string; away: number };
const WHAT: Record<EventName, (z: string) => string> = {
  "Broke above resistance": z => `closed above resistance at ${z}`, "Broke below support": z => `closed below support at ${z}`,
  "Bounced off support": z => `dipped into support at ${z} and closed back above it`, "Turned back at resistance": z => `reached resistance at ${z} and closed back below it`,
  "Failed breakout": z => `fell back through ${z} within five bars of breaking above it (a bull trap)`, "Failed breakdown": z => `climbed back through ${z} within five bars of breaking below it (a bear trap)`,
  "Breakout retest held": z => `came back to ${z}, the old resistance, and held above it`, "Breakdown retest held": z => `came back to ${z}, the old support, and stayed below it`,
};
export const band = (z: { lo: number; hi: number }) => { const a = f(z.lo), b = f(z.hi); return a === b ? a : `${a} to ${b.slice(1)}`; };
/** Better or worse than chance, in words. Gaps under 4 points, or two standard errors, count as noise. */
function verdict(got: number, random: number, n: number) {
  const noise = Math.max(4, 200 * Math.sqrt((got / 100) * (1 - got / 100) / Math.max(1, n))), gap = got - random;
  return gap > noise ? "somewhat better than" : gap < -noise ? "worse than" : "about the same as";
}
/** Zones as the page shows them. `on` words the date of bar i. */
const viewZones = (picked: Zone[], B: Bar[], price: number, on: (i: number) => string) => picked.map((z): ZoneView => {
  const role = z.lo > price ? "resistance" : z.hi < price ? "support" : "at price", away = role === "at price" ? 0 : ((role === "support" ? z.hi : z.lo) / price - 1) * 100, last = z.touches[z.touches.length - 1], k = z.touches.length;
  return { lo: z.lo, hi: z.hi, average: z.touches.reduce((s, t) => s + t.p, 0) / k, role, away, turn: last.p, turns: k, touches: z.touches.map(t => ({ time: B[t.i].d, value: t.p })),
    text: `${k === 1 ? `a single swing ${last.t === "H" ? "high" : "low"}` : `turned ${k} times, last`} ${on(last.i)}${flipped(z) ? "; has been both support and resistance" : ""}` };
});
/** The bands of the monthly Levels chart. `done` counts the finished months, `swing` is the smallest turn that counts, and `years` is the look-back (0: full history). */
export function monthlyBands(B: Bar[], done: number, swing = FIXED.monthly, years = 0): ZoneView[] {
  if (done < 2) return [];
  const price = B[B.length - 1].c;
  return viewZones(listed(zones(B.slice(0, done), { ...MONTHLY_ZONES, swing, window: lookBars("monthly", years) }, CHART.apart), price, CHART.shown), B, price, i => `in ${new Date(B[i].d).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}`);
}
/** `years` is the look-back (0: full history). `swing` is the smallest turn that counts, if it is not the standard one. The summary card always keeps the standard one. */
export function zoneStudy(B: Bar[], tf: Frame, done = B.length, swing = FIXED[tf], years = 0) {
  const scale = { ...(tf === "daily" ? DAILY_ZONES : WEEKLY_ZONES), swing, window: lookBars(tf, years) }, period = lookText(years),
    untested = (swing === FIXED[tf] ? "" : ` These past results were measured with ${percent(FIXED[tf])}% turns, not the ${percent(swing)}% set now.`) + (years ? ` ${swing === FIXED[tf] ? "These past results" : "They also"} used the full price history, not the ${years > 1 ? `${years} years` : "year"} set now.` : ""),
    F = B.slice(0, done), n = B.length, price = B[n - 1].c, s = span(tf), rec = REC[tf];
  // Zones and events use finished bars only. Where price stands among them uses the latest price.
  const all = zones(F, scale, CHART.apart), many = all.filter(z => z.touches.length > 1), window = B.slice(-scale.window), top = window.reduce((x, b) => Math.max(x, b.h), 0), low = window.reduce((x, b) => Math.min(x, b.l), Infinity);
  const on = (i: number) => `${tf === "daily" ? "on " : "in the week of "}${day(B[i].d)}`, atr = atrSeries(F)[done - 1];
  const picked = listed(all, price, CHART.shown), list = viewZones(picked, B, price, on), sections: Section[] = [];
  const up = picked.filter(z => z.lo > price).reverse(), down = picked.filter(z => z.hi < price), inside = picked.filter(z => z.lo <= price && z.hi >= price), r = up[0], d = down[0];
  const room = r ? r.lo - price : null, risk = d ? price - d.lo : null;
  const at = inside.length ? `Price is inside a zone at ${band(inside[0])}, so it is being tested now. A close above ${f(inside[0].hi)} or below ${f(inside[0].lo)} shows which side won. ` : "";
  sections.push({ title: "Where price is", text: at + (r && d ? `The next resistance starts ${signed((r.lo / price - 1) * 100)} away and the next support ${signed((d.hi / price - 1) * 100)} away. Rising to resistance would gain ${f(room!)}, and falling to the far side of support would lose ${f(risk!)}, a ratio of ${(room! / risk!).toFixed(1)} to 1.`
    : r ? `There is no support below ${period}. The low of that period is ${f(low)}.` : d ? `There is no resistance above ${period}. The high of that period is ${f(top)}.` : `No other turning point was found ${period}.`) + (Number.isFinite(atr) ? ` A normal ${s}'s range is ${f(atr)}, so a level closer than that can be touched by chance.` : "") });

  const P = pivots(F, scale.swing), st = structure(P, B[done - 1].c), pair = (a: { p: number }[]) => `${f(a[0].p)} then ${f(a[1].p)}`;
  const action: Section[] = [];
  const trend = !st ? "Too few swings" : st.state === "mixed" ? "No clear order" : st.broken ? `${st.state === "up" ? "Uptrend" : "Downtrend"} order broken` : st.state === "up" ? "Higher highs and higher lows" : "Lower highs and lower lows";
  if (st) {
    const size = `Swings of at least ${percent(swing)}% are counted.`, e = st.turn && rec.events[`${st.state === "up" ? "Higher" : "Lower"} highs and lows${st.broken ? ", broken" : ""}`];
    action.push({ title: `Swing order: ${trend.toLowerCase()}`, text: `The last two highs were ${pair(st.highs)}, and the last two lows were ${pair(st.lows)}. ${st.state === "mixed" ? `They point different ways, so price is ranging or changing direction. A close above ${f(st.highs[1].p)} or below ${f(st.lows[1].p)} would give the next clue.`
      : st.broken ? `Price has since closed ${st.state === "up" ? "below the last swing low" : "above the last swing high"} at ${f(st.turn!.p)}, which is the first sign that the ${st.state === "up" ? "rise" : "decline"} has ended.` : `The order holds until a close ${st.state === "up" ? "below the last swing low" : "above the last swing high"} at ${f(st.turn!.p)} (${signed((st.turn!.p / price - 1) * 100)}).`} ${size}${e ? ` In past cases, price moved the way this suggests first ${e.right}% of the time, against ${e.random}% from random ${s}s.${untested}` : ""}` });
  }
  const events = zoneEvents(F, scale, done - 150).filter(e => e.i >= done - RECENT).slice(-EVENTS).reverse().map(e => {
    const x = rec.events[e.name];
    return { name: e.name, side: e.side, date: B[e.i].d, text: `Price ${WHAT[e.name](band(e.zone))}.`, record: x ? `${x.right}% (random ${s}s ${x.random}%)` : "Not tested" };
  });
  const h = rec.hold, line = (k: "support" | "resistance") => `${k === "support" ? "Support" : "Resistance"} held in ${h[k].held}% of ${h[k].n.toLocaleString("en-IN")} settled cases, against ${h[k].random}% for levels placed at random the same distance away (${verdict(h[k].held, h[k].random, h[k].n)} chance).`;
  sections.push({ title: "Past record", text: `A zone held if price reached it and then moved two normal ${s}s' ranges away before closing beyond it, within ${FOLLOWED[tf]}. ${line("support")} ${line("resistance")} More touches did not make a zone more reliable once distance was allowed for. Use the zones to plan entries, stops and targets, not as a reason to expect a turn.${untested}` });
  return { list, sections, action, events, untested, trend, side: st && !st.broken ? st.state : "mixed" };
}
/** Zones still ahead of price between a pattern's breakout level and its second target, nearest first. */
export function inTheWay(list: ZoneView[], side: "up" | "down", level: number, target: number): ZoneView[] {
  const up = side === "up", near = (z: ZoneView) => (up ? z.lo : z.hi);
  return list.filter(z => z.touches.length > 1 && z.role === (up ? "resistance" : "support") && (up ? near(z) > level * 1.005 && near(z) < target : near(z) < level * 0.995 && near(z) > target)).sort((a, b) => Math.abs(near(a) - level) - Math.abs(near(b) - level));
}
