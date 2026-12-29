import type { Analysis } from "./analyze";
import { rsi, sma } from "./engine/indicators";
// The daily Elliott chart with every usable price. Built in the browser from the compact price lists, so that the page stays quick to load.
export function fullDaily(a: Pick<Analysis, "prices" | "older" | "charts">): Analysis["charts"]["daily"] {
  const all = [...a.older.prices, ...a.prices], C = all.map(p => p[4]);
  const line = (v: number[]) => v.map((value, k) => ({ time: all[k][0], value })).filter(p => Number.isFinite(p.value));
  return {
    bars: all.map(([time, open, high, low, close]) => ({ time, open, high, low, close })),
    sma20: line(sma(C, 20)), sma50: line(sma(C, 50)), sma200: line(sma(C, 200)), rsi: line(rsi(C)), demark: [], waves: a.charts.daily.waves,
  };
}
