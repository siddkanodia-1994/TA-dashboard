import type { Bar } from "./indicators";
import { type Count, type Point, RETRACE } from "./elliott";
import { type Big, wave5Targets } from "./bigpicture";
// Where wave 2 or wave 4 usually ends, as prices, from the moment the wave before it may have ended.
/** Shares of the wave before that a wave 4 usually gives back. Wave 2 uses the shares that every count is held to. */
export const RETRACE4 = [0.236, 0.5] as const;
/** A zone the limit leaves narrower than this share says nothing useful. */
const THIN = 0.05;
export type Pullback = {
  wave: 2 | 4; /** Direction of the pullback, against the count. */ dir: "up" | "down"; /** End of wave 1 or 3 so far. */ from: Point;
  /** Usual end of the pullback, the nearer price first. */ zone: [number, number]; /** Shares given back at those prices. The second is smaller than usual when the limit cuts the zone short. */ shares: [number, number];
  /** Price the pullback may not pass: the start of wave 1, or the end of wave 1 for wave 4. */ limit: number;
  /** "ahead": price has not reached the zone. "inside": it has. "past": it has gone beyond it. */ state: "ahead" | "inside" | "past";
  /** Where the next wave's first usual target would be if the pullback ends at either edge of the zone. */ next: [number, number] | null;
};
type Waves = { wave: 2 | 4; /** Start of the wave that is being given back. */ base: number; from: Point; limit: number };
/** Null when wave 3 has gained too little for a usual wave 4 to stay out of wave 1, or when price has already passed the limit. */
export function pullbackZone(B: Bar[], { wave, base, from, limit }: Waves): Pullback | null {
  const s = from.p > base ? 1 : -1, size = Math.abs(from.p - base), room = Math.abs(from.p - limit) / size, usual = wave === 2 ? RETRACE : RETRACE4;
  const at = (k: number) => from.p - s * k * size, shares: [number, number] = [usual[0], Math.min(usual[1], room)];
  if (size <= 0 || (from.p - limit) * s <= 0 || shares[1] < shares[0] + THIN) return null;
  const back = B.slice(from.i + 1).reduce((x, b) => Math.max(x, ((from.p - (s === 1 ? b.l : b.h)) * s) / size), 0); if (back >= room) return null;
  return { wave, dir: s === 1 ? "down" : "up", from, zone: [at(shares[0]), at(shares[1])], shares, limit, state: back < shares[0] ? "ahead" : back <= shares[1] ? "inside" : "past", next: null };
}
/** The pullback that comes next, or is running, in a bigger count. `vague`: the start of wave (1) is not known, so nothing measured from it is given. */
export function bigPullback(b: Big, B: Bar[], vague = false): Pullback | null {
  const s = b.dir === "up" ? 1 : -1;
  if (b.one && (b.stage === "wave 1" || b.stage === "wave 2")) {
    const z = vague ? null : pullbackZone(B, { wave: 2, base: b.origin.p, from: b.one, limit: b.origin.p }), size = b.one.p - b.origin.p;
    return z && { ...z, next: b.stage === "wave 1" ? [z.zone[0] + size, z.zone[1] + size] : null };
  }
  if (b.one && b.two && b.three && (b.stage === "wave 3" || b.stage === "wave 4")) {
    const z = pullbackZone(B, { wave: 4, base: b.two.p, from: b.three, limit: b.one.p }), first = Math.abs(b.one.p - b.origin.p);
    return z && { ...z, next: b.stage === "wave 3" && !vague ? z.zone.map(four => wave5Targets(s, first, b.three!.p, four).targets[0]) as [number, number] : null };
  }
  return null;
}
/** The same for a count in "Latest swings". */
export function countPullback(c: Count, B: Bar[]): Pullback | null {
  const p = c.points;
  if (c.stage === "wave 2 forming") return pullbackZone(B, { wave: 2, base: p[0].p, from: p[1], limit: p[0].p });
  if ((c.stage === "wave 3 started" || c.stage === "wave 4 forming") && p[3]) return pullbackZone(B, { wave: 4, base: p[2].p, from: p[3], limit: p[1].p });
  return null;
}
