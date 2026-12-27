import type { Bar } from "./indicators";
import type { Pivot } from "./elliott";

/** Smallest swing, as a share of price, that counts as a high or low for the summary card. */
export const LEVEL_SWING = 0.06;
/** Support sits at least this many ATRs (normal daily movements) below the price. */
export const ROOM = 1;
/**
 * The summary card's levels at bar i, from the swings known by then.
 * Confirmation is the nearest swing high above the price and the targets are the next ones up, each 3% apart.
 * Support is the latest swing low with room for normal movement. `near` is a closer low that was passed over.
 */
export function cardLevels(B: Bar[], swings: Pivot[], atr: number, i = B.length - 1, room = ROOM) {
  const price = B[i].c, P = swings.slice(-30), cap = Math.min(price * 0.995, price - room * atr);
  let low = Infinity, high = 0;
  for (let j = Math.max(0, i - 249); j <= i; j++) { low = Math.min(low, B[j].l); high = Math.max(high, B[j].h); }
  const lows = P.filter(p => p.t === "L"), latest = lows.findLast(p => p.p < price * 0.995)?.p;
  const support = lows.findLast(p => p.p < cap)?.p ?? Math.min(low, price - room * atr);
  const highs = P.filter(p => p.t === "H" && p.p > price * 1.005).map(p => p.p).sort((a, b) => a - b);
  const trigger = highs[0] ?? high, further = highs.filter(x => x > trigger * 1.03);
  const t1 = further[0] ?? trigger + (trigger - support);
  const t2 = further.find(x => x > t1 * 1.03) ?? t1 + (trigger - support);
  return { support, near: latest != null && latest > support ? latest : null, trigger, targets: [t1, t2] as [number, number], stop: support * 0.995 };
}
