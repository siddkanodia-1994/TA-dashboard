import { type Bar, adxSeries, atrSeries, ema, rsi, sma } from "./indicators";
// The summary card's levels on one timeframe: swings, ranges, zones, breakouts, retests and targets.
// `runCard` reads finished bars from oldest to newest and keeps every zone's state, so nothing it says about a bar can depend on a later one.
// The principles (old lows and range bases support, broken resistance supports, a break needs a close) are published. Every number below is a setting of ours, not an expert rule.

export type Tf = "daily" | "weekly" | "monthly";
export type Settings = {
  /** Candles on each side of a swing high or low. */ pivot: number;
  /** Candles in which the reaction after a swing is measured. */ observe: number;
  /** Half width of a zone, and the distance within which levels are one zone, in ATRs. A merged zone is at most `widest`. */ half: number; join: number; widest: number;
  /** Trading range: fewest and most candles, greatest height in ATRs. */ range: { least: number; most: number; height: number };
  /** Breakout: buffer above the zone for the first close, distance of a strong close, volume against the average of `volumeBars` earlier candles. */ buffer: number; strong: number; volume: number; volumeBars: number;
  /** Candles after confirmation in which a retest counts, and how far a dip may go below the zone. */ retest: [number, number]; dip: number;
  /** Candles for which a confirmed breakout and its targets are followed. */ horizon: number;
  /** Reactions in ATRs: one that makes a level meaningful, and a major one. */ meaningful: number; major: number;
  /** Simple averages, and the one that decides the trend. */ averages: number[]; trend: number;
  /** Volume profile: candles read, price bins, and how far above or below the mean bin a node is. */ profile: { bars: number; bins: number; high: number; low: number };
  /** Measured move and Fibonacci multiples for targets 1 and 2. */ measured: [number, number]; fib: [number, number];
  /** Fewest candles of history. */ least: number;
};
const COMMON = { half: 0.25, join: 0.5, widest: 1.5, buffer: 0.1, strong: 0.5, volume: 1.5, volumeBars: 20, dip: 0.25, meaningful: 1, major: 3, measured: [0.5, 1] as [number, number], fib: [1.272, 1.618] as [number, number] };
export const SETTINGS: Record<Tf, Settings> = {
  daily: { ...COMMON, pivot: 5, observe: 20, range: { least: 15, most: 120, height: 8 }, retest: [2, 15], horizon: 60, averages: [20, 50, 100, 200], trend: 200, profile: { bars: 250, bins: 50, high: 1.5, low: 0.5 }, least: 50 },
  weekly: { ...COMMON, pivot: 3, observe: 10, range: { least: 6, most: 52, height: 8 }, retest: [1, 6], horizon: 12, averages: [20, 40, 50, 100], trend: 40, profile: { bars: 104, bins: 50, high: 1.5, low: 0.5 }, least: 30 },
  monthly: { ...COMMON, pivot: 2, observe: 6, range: { least: 4, most: 24, height: 8 }, retest: [1, 3], horizon: 3, averages: [10, 20, 40], trend: 10, profile: { bars: 60, bins: 50, high: 1.5, low: 0.5 }, least: 24 },
};
/** `seen` is the bar on which the last candle to its right closed. `reaction` is the furthest move away within `observe` candles, in ATRs at the swing. */
export type Swing = { side: "high" | "low"; p: number; i: number; seen: number; atr: number; reaction: number };
export type Breakout = {
  first: number; at: number; route: "A" | "B"; volume: number | null;
  retest: "pending" | "in progress" | "defended" | "successful" | "none";
  touched: boolean; failed: number | null;
};
export type Zone = {
  lo: number; hi: number; ref: number; role: "support" | "resistance"; swings: Swing[]; /** Edge of a trading range. */ range: boolean; prices: number[]; formed: number;
  /** Separate visits after the zone formed, those price turned away from by one ATR, and the bar of the latest such turn. */ tests: number; held: number; lastHeld: number | null;
  away: boolean; testing: boolean; breaks: number; lastBreak: number | null;
  /** First close above it that still needs confirming. */ waiting: number | null; /** Bar on which such a close was not followed up. */ slipped: number | null; breakout: Breakout | null;
};
export type Range = { lo: number; hi: number; start: number; found: number; end: number | null; up: boolean; waiting: boolean };
export type Method = "past resistance" | "range height" | "chart pattern" | "Fibonacci";
export type Target = { p: number; lo: number; hi: number; method: Method; why: string; zone: Zone | null };
export type Projection = { method: Method; targets: [number, number]; why: string };
export type Targets = { picked: [Target | null, Target | null]; projections: Projection[] };
/** A chart pattern whose breakout level and height are known at bar `at`. */
export type Height = { name: string; at: number; level: number; height: number };
export type Plan = { zone: Zone; lo: number; hi: number; at: number; targets: Targets; hit: [number | null, number | null]; ended: "failed" | "reached" | "expired" | null; endedAt: number | null };
export type Strength = "Strong" | "Moderate" | "Weak" | "Unconfirmed";

export const reaction = (z: Zone) => z.swings.reduce((m, s) => Math.max(m, s.reaction), 0);
/** Three things count: a reaction of over 3 ATR, the edge of a trading range, and two successful tests. All three make a level strong, two moderate, one (or a reaction of 1 ATR) weak. Volume and averages are listed as evidence but never change the class. */
export function strength(z: Zone, i: number, s: Settings): Strength {
  const n = +(reaction(z) > s.major) + +z.range + +(z.held >= 2);
  if (n > 1) return n > 2 ? "Strong" : "Moderate";
  return n || (reaction(z) >= s.meaningful && z.swings.some(x => i >= x.i + s.observe)) ? "Weak" : "Unconfirmed";
}
/** A confirmed swing at bar t, or null: higher than every candle on its left, and not lower than any on its right. */
export function swingAt(B: Bar[], t: number, n: number): { high: boolean; low: boolean } {
  if (t < n || t + n >= B.length) return { high: false, low: false };
  let high = true, low = true;
  for (let k = 1; k <= n; k++) { high &&= B[t].h > B[t - k].h && B[t].h >= B[t + k].h; low &&= B[t].l < B[t - k].l && B[t].l <= B[t + k].l; }
  return { high, low };
}
/** Touches of a range's edges in order, "U" and "D". A second touch of one edge counts only after price has crossed the middle. */
export function edgeTouches(B: Bar[], from: number, to: number, lo: number, hi: number, near: number): string {
  let out = "", up = true, down = true; const mid = (lo + hi) / 2;
  for (let j = from; j <= to; j++) {
    if (up && B[j].h >= hi - near) { out += "U"; up = false; } else if (down && B[j].l <= lo + near) { out += "D"; down = false; }
    if (B[j].l < mid) up = true; if (B[j].h > mid) down = true;
  }
  return out;
}
/** The longest sideways range ending at bar i: at most 8 ATR high, each edge touched twice, and the touches not all of one edge before the other. */
export function rangeAt(B: Bar[], i: number, atr: number, from: number, s: Settings): { lo: number; hi: number; start: number } | null {
  const { least, most, height } = s.range, los: number[] = [], his: number[] = []; let lo = Infinity, hi = -Infinity;
  for (let j = i; j >= Math.max(from, i - most + 1); j--) { lo = Math.min(lo, B[j].l); hi = Math.max(hi, B[j].h); if (hi - lo > height * atr) break; los.push(lo); his.push(hi); }
  for (let n = los.length; n >= least; n = n > 40 ? Math.max(40, Math.floor(n * 0.93)) : n - 1) {
    const start = i - n + 1, t = edgeTouches(B, start, i, los[n - 1], his[n - 1], s.join * atr);
    if ((t.match(/U/g)?.length ?? 0) >= 2 && (t.match(/D/g)?.length ?? 0) >= 2 && t.replace(/(.)\1+/g, "$1").length >= 3 && his[n - 1] > los[n - 1]) return { lo: los[n - 1], hi: his[n - 1], start };
  }
  return null;
}
/** Volume against the average of the candles before it, which leave out the candle itself. */
export const volumeRatio = (B: Bar[], i: number, n = 20) => { if (i < n) return null; let v = 0; for (let j = i - n; j < i; j++) v += B[j].v; return v > 0 ? (B[i].v * n) / v : null; };
const minTick = (p: number) => (p < 250 ? 0.01 : 0.05);

export type Run = ReturnType<typeof runner>;
/** Keeps the state of one timeframe. Call `step` for each finished bar in turn. `volume` is false where the feed has no real traded volume, as for an index. */
export function runner(B: Bar[], tf: Tf, volume = true, heights: Height[] = [], s: Settings = SETTINGS[tf]) {
  const atr = atrSeries(B), zones: Zone[] = [], swings: Swing[] = [], ranges: Range[] = []; let open: Swing[] = [], plan: Plan | null = null, i = -1;
  const own = (p: number, a: number) => Math.max(s.half * a, minTick(p));
  function add(p: number, side: "high" | "low", at: number, a: number, swing: Swing | null) {
    let z: Zone | null = null; const w = own(p, a);
    for (const x of zones) if (Math.abs(x.ref - p) <= s.join * a && Math.max(x.hi, p + w) - Math.min(x.lo, p - w) <= s.widest * a && (!z || Math.abs(x.ref - p) < Math.abs(z.ref - p))) z = x;
    if (!z) {
      z = { lo: p - w, hi: p + w, ref: p, role: side === "high" ? "resistance" : "support", swings: swing ? [swing] : [], range: !swing, prices: [p], formed: at, tests: 0, held: 0, lastHeld: null, away: false, testing: false, breaks: 0, lastBreak: null, waiting: null, slipped: null, breakout: null };
      zones.push(z);
    } else {
      z.lo = Math.min(z.lo, p - w); z.hi = Math.max(z.hi, p + w); z.formed = Math.min(z.formed, at);
      if (swing) {
        // A swing just outside the old edges is a visit that `visit` did not see. One inside them is already counted.
        if (z.away) { z.tests++; z.away = false; z.testing = true; }
        z.swings.push(swing);
      } else z.range = true;
      z.prices.push(p); z.ref = z.prices.reduce((x, y) => x + y, 0) / z.prices.length;
    }
    // Overlapping zones with the same role become one, unless that would make a wide band.
    for (let k = zones.length - 1; k >= 0; k--) {
      const x = zones[k]; if (x === z || x.role !== z.role || x.lo > z.hi || x.hi < z.lo || Math.max(x.hi, z.hi) - Math.min(x.lo, z.lo) > s.widest * a || x.waiting != null || z.waiting != null || plan?.zone === x) continue;
      z.lo = Math.min(x.lo, z.lo); z.hi = Math.max(x.hi, z.hi); z.formed = Math.min(x.formed, z.formed); z.swings = [...x.swings, ...z.swings].sort((q, r) => q.i - r.i); z.range ||= x.range; z.prices = [...x.prices, ...z.prices];
      z.ref = z.prices.reduce((q, r) => q + r, 0) / z.prices.length; z.tests = Math.max(x.tests, z.tests); z.held = Math.max(x.held, z.held); z.lastHeld = x.lastHeld == null ? z.lastHeld : Math.max(x.lastHeld, z.lastHeld ?? 0);
      z.breaks = Math.max(x.breaks, z.breaks); z.lastBreak = x.lastBreak == null ? z.lastBreak : Math.max(x.lastBreak, z.lastBreak ?? 0); z.breakout ??= x.breakout; z.away &&= x.away; z.testing ||= x.testing; zones.splice(k, 1);
    }
    return z;
  }
  /** Counts visits: price must first close one ATR away, then come back. The visit is successful once price closes one ATR away again. */
  function visit(z: Zone, b: Bar, a: number) {
    const up = z.role === "support", gone = up ? b.c >= z.hi + a : b.c <= z.lo - a, here = up ? b.l <= z.hi : b.h >= z.lo;
    if (here && z.away) { z.tests++; z.away = false; z.testing = true; }
    if (gone) { if (z.testing) { z.held++; z.lastHeld = i; } z.testing = false; z.away = true; }
  }
  const flip = (z: Zone, role: Zone["role"]) => { z.role = role; z.breaks++; z.lastBreak = i; z.away = false; z.testing = false; z.waiting = null; };
  /** After a confirmed breakout: has price come back to the zone, and has it recovered? */
  function retest(z: Zone, x: Breakout, b: Bar, before: Bar, a: number) {
    const age = i - x.at; if (x.failed != null || x.retest === "successful" || x.retest === "none") return;
    if (b.c < z.lo) return;
    if (age > s.retest[1]) { x.retest = "none"; return; }
    if (age < s.retest[0]) return;
    const tolerated = b.l >= z.lo - s.dip * a;
    if (b.l <= z.hi) { x.retest = x.retest === "defended" ? "defended" : "in progress"; x.touched = tolerated; }
    if (!x.touched) return;
    const engulfs = before.c < before.o && b.c > b.o && b.o <= before.c && b.c >= before.o;
    if (b.c > z.hi && (engulfs || b.c > before.h)) x.retest = "successful";
    else if (b.l <= z.hi && b.c > b.o && b.c >= (b.h + b.l) / 2) x.retest = "defended";
  }
  function step() {
    i++; const b = B[i], a = atr[i], ratio = volume ? volumeRatio(B, i, s.volumeBars) : null; if (!Number.isFinite(a) || !i) return;
    /** Route A: a close past the buffer and the next close also above. Route B: one close half an ATR above, on heavy volume. */
    const route = (hi: number, waiting: boolean): "A" | "B" | "first" | null =>
      waiting ? (b.c > hi ? "A" : null) : b.c >= hi + s.strong * a && ratio != null && ratio >= s.volume ? "B" : b.c > hi + s.buffer * a ? "first" : null;
    let broke: Zone | null = null;
    for (const z of zones) {
      if (z.role === "support") {
        if (b.c < z.lo) {
          if (z.breakout && z.breakout.failed == null && i - z.breakout.at <= s.horizon) z.breakout.failed = i;
          flip(z, "resistance"); continue;
        }
        if (z.breakout) retest(z, z.breakout, b, B[i - 1], a);
      } else {
        const was = z.waiting, r = route(z.hi, was != null);
        if (r === "first") { z.waiting = i; }
        else if (r) {
          flip(z, "support"); z.breakout = { first: was ?? i, at: i, route: r, volume: r === "A" ? volume ? volumeRatio(B, was!, s.volumeBars) : null : ratio, retest: "pending", touched: false, failed: null };
          if (meaningful(z) && (!broke || z.hi > broke.hi)) broke = z;
          continue;
        } else if (was != null) { z.waiting = null; z.slipped = i; }
      }
      visit(z, b, a);
    }
    const last = ranges[ranges.length - 1];
    if (last && last.end == null) {
      const w = own(last.hi, a), r = route(last.hi + w, last.waiting);
      if (r === "A" || r === "B") { last.end = i; last.up = true; } else if (b.c < last.lo - w) last.end = i; else last.waiting = r === "first";
    }
    if (!last || last.end != null) {
      const found = i >= s.range.least ? rangeAt(B, i, a, last ? last.end! + 1 : 0, s) : null;
      if (found) { ranges.push({ ...found, found: i, end: null, up: false, waiting: false }); add(found.hi, "high", found.start, a, null); add(found.lo, "low", found.start, a, null); }
    }
    // The last candle on the right has closed, so the swing is confirmed today.
    const t = i - s.pivot;
    if (t >= s.pivot && Number.isFinite(atr[t])) {
      const { high, low } = swingAt(B, t, s.pivot);
      for (const side of ["high", "low"] as const) if (side === "high" ? high : low) {
        const x: Swing = { side, p: side === "high" ? B[t].h : B[t].l, i: t, seen: i, atr: atr[t], reaction: 0 }; swings.push(x); open.push(x);
        for (let j = t + 1; j < i; j++) react(x, B[j]);
        add(x.p, side, t, atr[t], x);
      }
    }
    open = open.filter(x => i <= x.i + s.observe); for (const x of open) react(x, b);
    follow(b); if (broke) plan = { zone: broke, lo: broke.lo, hi: broke.hi, at: i, targets: targets(broke), hit: [null, null], ended: null, endedAt: null };
  }
  const react = (x: Swing, b: Bar) => { x.reaction = Math.max(x.reaction, (x.side === "high" ? x.p - b.l : b.h - x.p) / x.atr); };
  /** The breakout being followed: which targets has price reached, and has it failed? */
  function follow(b: Bar) {
    if (!plan || plan.ended) return;
    const end = (why: Plan["ended"]) => { plan!.ended = why; plan!.endedAt = i; };
    plan.targets.picked.forEach((t, k) => { if (t && plan!.hit[k] == null && b.h >= t.p) plan!.hit[k] = i; });
    if (b.c < plan.lo) end("failed"); else if (plan.targets.picked[1] ? plan.hit[1] != null : plan.hit[0] != null) end("reached"); else if (i - plan.at >= s.horizon) end("expired");
  }
  const meaningful = (z: Zone) => reaction(z) >= s.meaningful || z.held > 0 || z.range || z.breaks > 0;
  /** The last swing up and its pullback: low A, high B, then low C above A. All three are confirmed, and the rise is over 3 ATR. */
  function swingUp(): { a: Swing; b: Swing; c: Swing } | null {
    const C = swings.findLast(x => x.side === "low"); if (!C) return null; let H: Swing | null = null;
    for (let k = swings.lastIndexOf(C) - 1; k >= 0; k--) {
      const x = swings[k]; if (x.side === "high") { if (x.i < C.i && x.p > (H?.p ?? C.p)) H = x; continue; }
      if (x.p >= C.p) continue;
      return H && H.p - x.p >= s.major * H.atr ? { a: x, b: H, c: C } : null;
    }
    return null;
  }
  /** Targets above a breakout zone. Past resistance comes first. A calculated target is used only where history has none, and prices from different methods are never averaged. */
  function targets(from: Zone): Targets {
    const a = atr[i], over = zones.filter(z => z !== from && z.role === "resistance" && z.lo > from.hi && meaningful(z)).sort((x, y) => x.lo - y.lo), one = over[0] ?? null;
    const apart = one ? over.filter(z => z.lo > one.hi) : [], big = apart.find(z => reaction(z) > s.major || z.range || z.held >= 2), two = big ?? apart[0] ?? null;
    const projections: Projection[] = [], push = (method: Method, base: number, h: number, k: [number, number], why: string) => { const t = k.map(x => base + x * h) as [number, number]; if (t[1] > from.hi) projections.push({ method, targets: t, why }); };
    const box = ranges.findLast(r => (r.end == null || (r.up && r.end >= i - 1)) && r.hi >= from.lo && r.hi <= from.hi); if (box) push("range height", box.hi, box.hi - box.lo, s.measured, `the ${pr(box.lo)} to ${pr(box.hi)} range`);
    const shape = heights.findLast(h => h.at <= i && h.at >= i - s.pivot && h.level >= from.lo - s.join * a && h.level <= from.hi + s.join * a); if (shape) push("chart pattern", shape.level, shape.height, s.measured, `the ${shape.name.toLowerCase()}`);
    const w = swingUp(); if (w) push("Fibonacci", w.c.p, w.b.p - w.a.p, s.fib, `the rise from ${pr(w.a.p)} to ${pr(w.b.p)} and the pullback to ${pr(w.c.p)}`);
    const past = (z: Zone | null, extra = ""): Target | null => z && { p: z.ref, lo: z.lo, hi: z.hi, method: "past resistance", why: extra, zone: z };
    const made = (x: Projection, k: 0 | 1): Target => ({ p: x.targets[k], lo: x.targets[k] - own(x.targets[k], a), hi: x.targets[k] + own(x.targets[k], a), method: x.method, why: x.why, zone: null });
    let t1 = past(one); if (!t1) { const x = projections.find(q => q.targets[0] > from.hi); t1 = x ? made(x, 0) : projections[0] ? made(projections[0], 1) : null; }
    let t2 = past(two, big ? "" : "minor"); if (!t2 && t1) { const beyond = (q: Projection, k: 0 | 1) => q.targets[k] - own(q.targets[k], a) > t1!.hi, x = projections.find(q => beyond(q, 1)); t2 = x ? made(x, x.method === "Fibonacci" && t1.zone && beyond(x, 0) ? 0 : 1) : null; }
    return { picked: [t1, t2], projections };
  }
  /** The nearest valid support that the close is not below. `below` skips zones above a later price. */
  function supports(below = Infinity) {
    const c = B[i].c, all = zones.filter(z => z.role === "support" && z.lo <= Math.min(c, below)), gap = (z: Zone) => Math.max(0, c - z.hi);
    const one = all.reduce<Zone | null>((x, z) => (!x || gap(z) < gap(x) || (gap(z) === gap(x) && z.lo > x.lo) ? z : x), null);
    const lower = one ? all.filter(z => z.hi < one.lo).sort((x, y) => y.hi - x.hi) : [];
    let two: Zone | null = null; for (const k of ["Strong", "Moderate", "Weak", "Unconfirmed"] as Strength[]) if ((two = lower.find(z => strength(z, i, s) === k) ?? null)) break;
    return { one, two };
  }
  /** The zone a breakout must pass: one already waiting for its second close, else the nearest meaningful one above. */
  function overhead(): Zone | null {
    const c = B[i].c, all = zones.filter(z => z.role === "resistance" && meaningful(z)), waiting = all.filter(z => z.waiting != null).sort((x, y) => y.hi - x.hi)[0];
    return waiting ?? all.filter(z => z.hi + s.buffer * atr[i] >= c).sort((x, y) => Math.max(0, x.lo - c) - Math.max(0, y.lo - c) || x.hi - y.hi)[0] ?? null;
  }
  return { B, tf, s, atr, volume, zones, swings, ranges, step, supports, overhead, targets, swingUp, meaningful, get i() { return i; }, get plan() { return plan; } };
}
const pr = (x: number) => `₹${x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 })}`;
/** The engine after the last bar of B. Null when there is too little history. */
export function runCard(B: Bar[], tf: Tf, volume = true, heights: Height[] = [], s: Settings = SETTINGS[tf]): Run | null {
  if (B.length < s.least) return null;
  const run = runner(B, tf, volume, heights, s); for (let k = 0; k < B.length; k++) run.step(); return run;
}
export type BreakoutStatus = "No breakout" | "Intraday breakout attempt" | "Closing-price breakout" | "Confirmed breakout" | "Retest pending" | "Retest in progress" | "Support defence observed" | "Successful retest" | "Failed breakout";
export type TargetStatus = "Not activated" | "Activated" | "T1 achieved" | "T2 achieved" | "Invalidated";
/** What the card shows after the last bar read. A confirmed breakout is followed until it fails, reaches its last target or its horizon ends. */
export function reading(run: Run) {
  const { i, B, s, plan } = run, live = plan && (!plan.ended || (plan.ended === "reached" && i - plan.endedAt! <= s.pivot)) ? plan : null, up = run.overhead(), waiting = up?.waiting != null ? up : null;
  // A new zone waiting for confirmation replaces the older breakout, unless that breakout sits higher.
  const followed = live && !(waiting && waiting.hi > live.hi) ? live : null, zone = followed?.zone ?? up;
  const recent = !followed && plan?.ended === "failed" && i - plan.endedAt! <= s.pivot ? { lo: plan.lo, hi: plan.hi, at: plan.endedAt!, same: plan.zone === up } : up?.slipped === i ? { lo: up.lo, hi: up.hi, at: i, same: true } : null;
  const x = followed?.zone.breakout, status: BreakoutStatus = followed ? (!x || x.retest === "none" ? "Confirmed breakout" : i === x.at ? "Confirmed breakout" : x.retest === "pending" ? "Retest pending" : x.retest === "in progress" ? "Retest in progress" : x.retest === "defended" ? "Support defence observed" : "Successful retest")
    : waiting ? "Closing-price breakout" : recent?.at === i ? "Failed breakout" : up && B[i].h > up.hi ? "Intraday breakout attempt" : recent ? "Failed breakout" : "No breakout";
  const targets = followed?.targets ?? (up ? run.targets(up) : { picked: [null, null], projections: [] } as Targets);
  const targetStatus: TargetStatus = followed ? followed.hit[1] != null ? "T2 achieved" : followed.hit[0] != null ? "T1 achieved" : "Activated" : status === "Failed breakout" && recent!.same ? "Invalidated" : "Not activated";
  return { zone, followed, waiting: !!waiting && !followed, status, targets, targetStatus, failed: status === "Failed breakout" ? recent : null, ...run.supports() };
}

export type Average = { n: number; value: number; role: "support" | "resistance" | null };
/** An average is a reference only. It counts as support when it is below price, flat or rising, was approached within half an ATR lately, and price has turned up from it before. The mirror image makes it resistance. */
export function averages(run: Run): Average[] {
  const { B, s, i, atr } = run, C = B.map(b => b.c);
  return s.averages.filter(n => i >= n + s.pivot).map(n => {
    const m = sma(C, n), v = m[i], a = atr[i], up = B[i].c >= v, slope = v - m[i - s.pivot], d = up ? 1 : -1, edge = (j: number) => (up ? B[j].l - m[j] : m[j] - B[j].h);
    let near = false, reacted = false;
    for (let j = Math.max(n, i - 6 * s.observe); j <= i; j++) {
      if (Math.abs(edge(j)) > s.join * atr[j]) continue;
      if (j >= i - s.observe) near = true;
      for (let k = j; k <= Math.min(i, j + s.observe) && !reacted; k++) { const gap = (B[k].c - m[k]) * d; if (gap < -s.join * atr[k]) break; if (gap >= s.meaningful * atr[k]) reacted = true; }
    }
    return { n, value: v, role: slope * d >= -s.buffer * a && near && reacted ? (up ? "support" : "resistance") : null };
  });
}
export type Profile = { from: number; to: number; poc: number; high: number[]; low: number[]; half: number };
/** Volume by price over a fixed number of candles. Each candle's volume is spread evenly over its range. Null without real volume. */
export function profile(run: Pick<Run, "B" | "s" | "i" | "volume">): Profile | null {
  const { B, i } = run, { bars, bins, high, low } = run.s.profile, from = Math.max(0, i - bars + 1); if (!run.volume) return null;
  let lo = Infinity, hi = 0, all = 0; for (let j = from; j <= i; j++) { lo = Math.min(lo, B[j].l); hi = Math.max(hi, B[j].h); all += B[j].v; } if (!(hi > lo) || !all) return null;
  const w = (hi - lo) / bins, v = new Array<number>(bins).fill(0), at = (k: number) => lo + (k + 0.5) * w, bin = (p: number) => Math.min(bins - 1, Math.floor((p - lo) / w));
  for (let j = from; j <= i; j++) { const b = B[j], x = bin(b.l), y = bin(b.h); if (x === y) { v[x] += b.v; continue; } for (let k = x; k <= y; k++) v[k] += (b.v * Math.max(0, Math.min(b.h, lo + (k + 1) * w) - Math.max(b.l, lo + k * w))) / (b.h - b.l); }
  const mean = all / bins, peak = (k: number, d: 1 | -1) => [k - 2, k - 1, k + 1, k + 2].every(q => q < 0 || q >= bins || (v[k] - v[q]) * d >= 0);
  const pick = (d: 1 | -1, ok: (x: number) => boolean) => v.flatMap((x, k) => (ok(x) && peak(k, d) ? [at(k)] : []));
  return { from, to: i, poc: at(v.indexOf(Math.max(...v))), high: pick(1, x => x >= high * mean), low: pick(-1, x => x <= low * mean), half: w / 2 };
}
/** Straight line along swing highs (or lows): at least three well-spaced touches, and no close clearly past it. Gives its price at the last bar. */
export function trendLine(run: Run, side: "high" | "low"): { p: number; touches: number; from: number } | null {
  const { B, s, i, atr } = run, P = run.swings.filter(x => x.side === side).slice(-8), d = side === "high" ? 1 : -1, near = s.join * atr[i]; let best: { p: number; touches: number; from: number } | null = null;
  for (let x = 0; x < P.length; x++) for (let y = x + 2; y < P.length; y++) {
    const m = (P[y].p - P[x].p) / (P[y].i - P[x].i), at = (j: number) => P[x].p + m * (j - P[x].i); let touches = 0, last = -Infinity;
    for (const q of P.slice(x)) if (Math.abs(q.p - at(q.i)) <= near && q.i - last > s.pivot) { touches++; last = q.i; }
    if (touches < 3 || (best && best.touches >= touches)) continue;
    let clean = true; for (let j = P[x].i; j <= i && clean; j++) clean = (B[j].c - at(j)) * d <= near;
    if (clean && at(i) > 0) best = { p: at(i), touches, from: P[x].i };
  }
  return best;
}
export type Trend = "Uptrend" | "Downtrend" | "Sideways";
/** Up: the last two swing highs and lows both rise and price is above the trend average. Down is the mirror image. Everything else is sideways. */
export function trendOf(run: Run): { trend: Trend; why: string } {
  const { B, s, i } = run, H = run.swings.filter(x => x.side === "high").slice(-2), L = run.swings.filter(x => x.side === "low").slice(-2), m = i + 1 >= s.trend ? sma(B.map(b => b.c), s.trend)[i] : null, c = B[i].c;
  if (H.length < 2 || L.length < 2) return { trend: "Sideways", why: "Fewer than two swing highs and lows." };
  const h = H[1].p > H[0].p, l = L[1].p > L[0].p, side = m == null ? null : c > m, word = (x: boolean) => (x ? "higher" : "lower");
  return { trend: h && l && side !== false && c >= L[1].p ? "Uptrend" : !h && !l && side !== true && c <= H[1].p ? "Downtrend" : "Sideways", why: `The last swing high is ${word(h)} and the last swing low ${word(l)}${side == null ? "" : `, and price is ${side ? "above" : "below"} the ${s.trend}-candle average`}.` };
}
export function momentum(run: Run) {
  const { B, i, atr } = run, C = B.map(b => b.c), slow = ema(C, 26), m = ema(C, 12).map((x, k) => x - slow[k]), sig = ema(m, 9), r = rsi(C)[i], x = adxSeries(B).value[i], h = m[i] - sig[i], h0 = m[i - 1] - sig[i - 1];
  return {
    rsi: { value: r, text: r > 70 ? "Overbought" : r >= 60 ? "Strong bullish" : r >= 50 ? "Positive" : r >= 40 ? "Weakening" : "Weak" },
    macd: { value: m[i], signal: sig[i], text: `${h >= 0 ? "Bullish" : "Bearish"}, ${h > h0 ? "improving" : "fading"}` },
    adx: Number.isFinite(x) ? { value: x, text: x < 20 ? "Weak trend" : x <= 25 ? "Developing" : "Stronger trend" } : null,
    atr: { value: atr[i], share: (100 * atr[i]) / C[i] },
  };
}
