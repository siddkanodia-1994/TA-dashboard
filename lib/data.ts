import { Bar } from "./engine/indicators";
// The only file that knows where prices come from. A licensed or broker feed replaces it.
const UA = { "User-Agent": "Mozilla/5.0" };
/** A feed that never answers must not hold the page. */
const WAIT = 15_000;
const ask = (url: string, more: RequestInit = {}) => fetch(url, { headers: UA, signal: AbortSignal.timeout(WAIT), ...more }).catch(e => { throw new Error(e?.name === "TimeoutError" ? "The price feed did not answer in time. Please try again." : "The price feed could not be reached. Please try again."); });
export type Close = { d: string; c: number };
/** `bars` are the last ten years. `older` are the days before them, read only by the weekly Elliott count, and `olderNotes` what was adjusted there. */
export type History = { symbol: string; name: string; bars: Bar[]; asOf: string; adjustments: string[]; older?: Bar[]; olderNotes?: Restated[]; /** An index has no traded volume of its own, so its bars carry zero volume and nothing may count as volume-confirmed. */ index?: boolean };
/** `d`: prices before this day were scaled. */
export type Restated = { d: string; note: string };
export async function search(q: string): Promise<{ symbol: string; name: string; exchange: string }[]> {
  const u = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0`;
  const r = await ask(u, { next: { revalidate: 3600 } } as RequestInit);
  if (!r.ok) throw new Error(`Search failed (${r.status})`);
  const j = await r.json();
  return (j.quotes ?? [])
    .filter((x: any) => /\.(NS|BO)$/.test(x.symbol) || (x.quoteType === "INDEX" && /^(NSI|BSE)$/.test(x.exchange)))
    .map((x: any) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: /\.BO$/.test(x.symbol) || x.exchange === "BSE" ? "BSE" : "NSE" }));
}
/** The feed has almost no history for some BSE listings, so fall back to the same company on NSE. */
export async function history(symbol: string): Promise<History> {
  const own = await fetchHistory(symbol);
  if (!symbol.endsWith(".BO") || own.bars.length >= 250) return own;
  const nse = await fetchHistory(symbol.replace(/\.BO$/, ".NS")).catch(() => null);
  if (!nse || nse.bars.length <= own.bars.length || nse.name !== own.name) return own;
  return { ...nse, adjustments: [`The feed has too little BSE history for ${symbol}, so NSE prices (${nse.symbol}) are shown.`, ...nse.adjustments] };
}
async function fetchHistory(symbol: string): Promise<History> {
  if (!/^([A-Z0-9&\-_]{1,25}\.(NS|BO)|\^[A-Z0-9.]{2,20})$/.test(symbol)) throw new Error("Unknown symbol format");
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=0&period2=9999999999&interval=1d`;
  const r = await ask(u, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "No price data for this symbol" : `Price feed failed (${r.status})`);
  const res = (await r.json()).chart.result?.[0];
  if (!res?.timestamp) throw new Error("No price data for this symbol");
  const index = res.meta.instrumentType === "INDEX";
  if (symbol.startsWith("^") && !(index && res.meta.currency === "INR")) throw new Error("Only Indian indices are covered");
  return { index, symbol, name: res.meta.longName || res.meta.shortName || symbol, asOf: new Date(res.meta.regularMarketTime * 1000).toISOString(), ...eras(toBars(res, index)) };
}
export type Quote = { symbol: string; price: number; change: number; day: string };
/** Only the latest price and its change on the day, from a month of days because some stocks rarely trade. Kept for a minute. */
export async function quote(symbol: string): Promise<Quote | null> {
  const r = await ask(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`, { next: { revalidate: 60 } } as RequestInit);
  const res = r.ok ? (await r.json()).chart.result?.[0] : null; if (!res) return null;
  const bars = toBars(res, res.meta.instrumentType === "INDEX"); adjust(bars);
  const b = bars[bars.length - 1], before = bars[bars.length - 2];
  return b && before ? { symbol, price: b.c, change: (b.c / before.c - 1) * 100, day: b.d } : null;
}
/** First bar of the last ten years. */
export function tenYears(all: Bar[]): number {
  const last = all[all.length - 1]?.d ?? "", from = `${+last.slice(0, 4) - 10}${last.slice(4)}`;
  return Math.max(0, all.findIndex(b => b.d >= from));
}
/** Leaves out up to five days in a row on which the feed quoted a tenth or a hundredth of the price, as it did for several ETFs in December 2019. Read as a split, they would shrink every older price. */
export function misscaled(all: Bar[]): { bars: Bar[]; dropped: Restated[] } {
  const bars: Bar[] = [], dropped: Restated[] = [], like = (x: number, y: number) => Math.abs(x / y - 1) < 0.2;
  for (let i = 0; i < all.length; i++) {
    const before = bars[bars.length - 1], k = before && [10, 100].find(n => like(all[i].c * n, before.c)); let j = i;
    if (k) while (j < all.length && j - i < 6 && like(all[j].c * k, before.c)) j++;
    if (k && j < all.length && j - i < 6 && like(all[j].c, before.c)) { dropped.push({ d: all[i].d, note: `${j - i} ${j - i === 1 ? "day" : "days"} from ${all[i].d} left out, because the feed gave prices ${k} times too low.` }); i = j - 1; } else bars.push(all[i]);
  }
  return { bars, dropped };
}
/**
 * Splits a full history into the last ten years and the usable days before them, both adjusted.
 * The feed's older prices have errors that later ones do not: a split entered on the wrong day shows as a fall and then a rise of several times.
 * Price limits rule out such a rise, so nothing before the last one is used, nor anything before a gap of over half a year.
 */
export function eras(raw: Bar[]): Required<Pick<History, "bars" | "older" | "adjustments" | "olderNotes">> {
  const { bars: all, dropped } = misscaled(raw), cut = tenYears(all); let from = cut;
  for (; from > 0; from--) {
    const a = all[from - 1], b = all[from];
    if (Math.min(b.o, b.c) / a.c > 1.35 || Date.parse(b.d) - Date.parse(a.d) > 183 * 864e5) break;
  }
  const used = all.slice(from), notes = restate(used), older = used.slice(0, cut - from), bars = used.slice(cut - from), first = bars[0]?.d ?? "";
  // A change on the first of the ten years moved only the prices before them.
  return { bars, older, adjustments: [...notes, ...dropped].filter(x => x.d > first).map(x => x.note), olderNotes: [...notes, ...dropped].filter(x => x.d <= first) };
}
const istDay = (t: number) => new Date((t + 19800) * 1000).toISOString().slice(0, 10);
/** Daily bars from one Yahoo chart result, without days that had no trade. An index keeps its days without volume, and its patchy volume is dropped. */
export function toBars(res: any, index = false): Bar[] {
  const q = res.indicators.quote[0], bars: Bar[] = [];
  (res.timestamp ?? []).forEach((t: number, k: number) => {
    const o = q.open[k], h = q.high[k], l = q.low[k], c = q.close[k], v = index ? 0 : q.volume[k];
    if (o == null || h == null || l == null || c == null || (!v && !index) || c <= 0 || o <= 0) return;
    const d = istDay(t);
    const bar = { d, o, h, l, c, v };
    if (bars.length && bars[bars.length - 1].d === d) bars[bars.length - 1] = bar; else bars.push(bar);
  });
  return bars;
}
/** Nifty 50 closes, for relative strength. Kept separate because index volume is often missing, and null on failure so a stock still loads. */
export async function nifty(): Promise<Close[] | null> {
  try {
    const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=10y&interval=1d", { headers: UA, next: { revalidate: 900 }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const res = (await r.json()).chart.result?.[0], out: Close[] = [];
    (res?.timestamp ?? []).forEach((t: number, k: number) => {
      const c = res.indicators.quote[0].close[k], d = new Date((t + 19800) * 1000).toISOString().slice(0, 10);
      if (!(c > 0)) return;
      if (out.length && out[out.length - 1].d === d) out[out.length - 1].c = c; else out.push({ d, c });
    });
    return out.length ? out : null;
  } catch { return null; }
}
/**
 * Back-adjusts what the feed missed. An overnight fall of over 30% that also holds to the close is either a split or bonus
 * (it matches a simple ratio) or most likely a demerger. Smaller demergers cannot be told apart from bad news, so they stay as they are.
 */
export const adjust = (bars: Bar[]): string[] => restate(bars).map(x => x.note);
function restate(bars: Bar[]): Restated[] {
  const ratios = [1 / 2, 1 / 3, 2 / 3, 1 / 4, 1 / 5, 1 / 10];
  const notes: Restated[] = [];
  for (let i = 1; i < bars.length; i++) {
    const g = bars[i].o / bars[i - 1].c;
    if (g > 0.7 || bars[i].c / bars[i - 1].c > 0.78) continue; // a price that recovers the same day was not restated
    const ratio = ratios.find(x => Math.abs(g / x - 1) < 0.04), f = ratio ?? g;
    // Volume scales with the share count, which a demerger does not change.
    for (let j = 0; j < i; j++) { const b = bars[j]; b.o *= f; b.h *= f; b.l *= f; b.c *= f; if (ratio) b.v /= f; }
    notes.push({ d: bars[i].d, note: ratio ? `Prices before ${bars[i].d} multiplied by ${f.toFixed(3)} (apparent split or bonus; please verify)`
      : `Prices before ${bars[i].d} multiplied by ${f.toFixed(3)}, because the ${((1 - g) * 100).toFixed(0)}% overnight fall looks like a demerger. Please verify: if it was a real fall, the older prices shown are too low.` });
  }
  return notes;
}
