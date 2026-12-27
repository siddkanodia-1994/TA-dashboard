import { Bar } from "./engine/indicators";
// The only file that knows where prices come from. A licensed or broker feed replaces it.
const UA = { "User-Agent": "Mozilla/5.0" };
export type Close = { d: string; c: number };
export type History = { symbol: string; name: string; bars: Bar[]; asOf: string; adjustments: string[] };
export async function search(q: string): Promise<{ symbol: string; name: string; exchange: string }[]> {
  const u = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0`;
  const r = await fetch(u, { headers: UA, next: { revalidate: 3600 } });
  if (!r.ok) throw new Error(`Search failed (${r.status})`);
  const j = await r.json();
  return (j.quotes ?? [])
    .filter((x: any) => /\.(NS|BO)$/.test(x.symbol))
    .map((x: any) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.symbol.endsWith(".NS") ? "NSE" : "BSE" }));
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
  if (!/^[A-Z0-9&\-]{1,20}\.(NS|BO)$/.test(symbol)) throw new Error("Unknown symbol format");
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=10y&interval=1d`;
  const r = await fetch(u, { headers: UA, cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "No price data for this symbol" : `Price feed failed (${r.status})`);
  const res = (await r.json()).chart.result?.[0];
  if (!res?.timestamp) throw new Error("No price data for this symbol");
  const bars = toBars(res);
  return {
    symbol, name: res.meta.longName || res.meta.shortName || symbol, bars,
    asOf: new Date(res.meta.regularMarketTime * 1000).toISOString(), adjustments: adjust(bars),
  };
}
/** Daily bars from one Yahoo chart result, without days that had no trade. */
export function toBars(res: any): Bar[] {
  const q = res.indicators.quote[0], bars: Bar[] = [];
  (res.timestamp ?? []).forEach((t: number, k: number) => {
    const o = q.open[k], h = q.high[k], l = q.low[k], c = q.close[k], v = q.volume[k];
    if (o == null || h == null || l == null || c == null || !v || c <= 0 || o <= 0) return;
    const d = new Date((t + 19800) * 1000).toISOString().slice(0, 10);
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
export function adjust(bars: Bar[]): string[] {
  const ratios = [1 / 2, 1 / 3, 2 / 3, 1 / 4, 1 / 5, 1 / 10];
  const notes: string[] = [];
  for (let i = 1; i < bars.length; i++) {
    const g = bars[i].o / bars[i - 1].c;
    if (g > 0.7 || bars[i].c / bars[i - 1].c > 0.78) continue; // a price that recovers the same day was not restated
    const ratio = ratios.find(x => Math.abs(g / x - 1) < 0.04), f = ratio ?? g;
    // Volume scales with the share count, which a demerger does not change.
    for (let j = 0; j < i; j++) { const b = bars[j]; b.o *= f; b.h *= f; b.l *= f; b.c *= f; if (ratio) b.v /= f; }
    notes.push(ratio ? `Prices before ${bars[i].d} multiplied by ${f.toFixed(3)} (apparent split or bonus; please verify)`
      : `Prices before ${bars[i].d} multiplied by ${f.toFixed(3)}, because the ${((1 - g) * 100).toFixed(0)}% overnight fall looks like a demerger. Please verify: if it was a real fall, the older prices shown are too low.`);
  }
  return notes;
}
