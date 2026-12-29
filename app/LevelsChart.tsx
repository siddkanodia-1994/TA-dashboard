"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Bar } from "@/lib/engine/indicators";
import type { Tf } from "@/lib/engine/card";
import { day, rupees, signed } from "@/lib/explain";

export type CardFrame = Tf;
/** `lo` and `hi` are the edges of the zone around the price. A level with an `id` can be clicked. */
export type Level = { id?: string; name: string; price: number; color: string; lo?: number; hi?: number };
/** One value per bar, or NaN where the average has too little history. */
export type Average = { color: string; values: number[] };
/** Narrower charts show only each level's price beside its line. The same width is in globals.css. */
const NARROW = 640;
/** Pixels per candle. A period whose candles would get less than `least` opens on its latest ones at `wide` and scrolls back:
 *  on a computer about a year of days, two years of weeks or four years of months. */
const WIDTH: Record<CardFrame, { least: number; wide: number }> = { daily: { least: 2.8, wide: 3.1 }, weekly: { least: 7, wide: 7.5 }, monthly: { least: 12, wide: 15 } };
/** Phones use this share of those widths. */
const PHONE: Record<CardFrame, number> = { daily: 0.74, weekly: 0.45, monthly: 0.45 };
const PER_MONTH: Record<CardFrame, number> = { daily: 21, weekly: 4.35, monthly: 1 };
const utc = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** Round steps for four to eight prices on the axis. */
const step = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 8)); return p * [1, 2, 5, 10].find(k => k * p >= range / 8)!; };
/** To the paisa, for reading one candle. */
const exact = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Prices on the axis, with decimals only when the steps need them. */
const axis = (v: number, gap: number) => { const d = gap >= 1 ? 0 : gap >= 0.1 ? 1 : 2; return v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }); };

/** Prices with the summary card's levels. `levels` runs from the highest to the lowest. */
export default function LevelsChart({ bars: all, tf, levels, bigger, averages, open, onOpen }: { bars: Bar[]; tf: CardFrame; levels: Level[]; bigger: { label: string; price: number; color: string }[]; averages: Average[]; open?: string; onOpen: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [{ w, h }, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<{ i: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; left: number } | null>(null), [scrolled, setScrolled] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const narrow = w < NARROW, now = levels.find(l => l.name === "Price now")!.price, length = Math.max(...levels.map(l => rupees(l.price).length)), long = length > 7;
  const TAG = narrow ? Math.max(58, 14 + 7.6 * length) : long ? 262 : 240, GAP = narrow ? 19 : 24;
  // The price axis on the left is as wide as its longest price.
  const left = 14 + 6.5 * Math.max(4, rupees(Math.max(...all.map(b => b.h), ...levels.map(l => l.price))).length - 1);
  const right = w - TAG, room = right - 8 - left, fit = room / all.length, share = narrow ? PHONE[tf] : 1;
  const scrolls = fit < WIDTH[tf].least * share, slot = scrolls ? WIDTH[tf].wide * share : fit;
  const view = scrolls ? Math.max(1, Math.floor(room / slot)) : all.length, hidden = all.length - view, back = Math.min(scrolled, hidden);
  const bars = all.slice(hidden - back, all.length - back), last = bars.length - 1, floor = h - 24, body = Math.min(9, Math.max(1, slot * 0.72));
  // A new timeframe, period or width starts at the latest bar.
  useLayoutEffect(() => { setScrolled(0); setAt(null); if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth; }, [all, w]);
  // The price scale lets go of the levels over the first sixth of a screen, so that old, much lower prices stay readable.
  const lines = averages.map(a => ({ ...a, values: a.values.slice(hidden - back, all.length - back) })), drawn = lines.flatMap(a => a.values.filter(Number.isFinite)), marks = [...levels, ...bigger].map(l => l.price);
  const low = Math.min(...bars.map(b => b.l), ...drawn), high = Math.max(...bars.map(b => b.h), ...drawn), hold = Math.max(0, 1 - (6 * back) / view);
  const lo = low - hold * Math.max(0, low - Math.min(...marks)), hi = high + hold * Math.max(0, Math.max(...marks) - high), range = hi - lo || 1;
  const x = (i: number) => left + (i + 0.5) * slot, y = (p: number) => 12 + ((hi - p) / range) * (floor - 24), inside = (p: number) => p >= lo - range / 1e6 && p <= hi + range / 1e6;
  const gap = step(range), grid: number[] = []; for (let g = Math.ceil(lo / gap) * gap; g <= hi; g += gap) grid.push(g);
  // Date labels at a regular step of months, the smallest that leaves each one room. January shows the year.
  const month = (i: number) => +bars[i].d.slice(0, 4) * 12 + +bars[i].d.slice(5, 7) - 1;
  const every = [1, 2, 3, 6, 12, 24, 36].find(n => slot * PER_MONTH[tf] * n >= 46) ?? 60;
  const part = (i: number) => Math.floor(month(i) / every);
  const dates = bars.flatMap((_, i) => ((i ? part(i) !== part(i - 1) : month(0) % every === 0) ? [i] : [])).filter((i, k, a) => k || a.length < 2 || x(a[1]) - x(i) > 36);
  const dated = (i: number) => { const m = part(i) * every; return m % 12 ? utc(new Date(Date.UTC(0, m % 12)).toISOString(), { month: "short" }).slice(0, 3) : String(m / 12); };
  const monthOf = (d: string) => utc(d, { month: "long", year: "numeric" }), when = (d: string) => (tf === "daily" ? day(d) : tf === "weekly" ? `Week of ${day(d)}` : monthOf(d));
  // Level labels keep their order and never overlap. Halfway between pushing them down and pushing them up keeps each near its line.
  const spots = levels.map(l => Math.min(Math.max(y(l.price), 12), floor - 2)), down = [...spots], up = [...spots];
  for (let k = 1; k < spots.length; k++) down[k] = Math.max(down[k], down[k - 1] + GAP);
  for (let k = spots.length - 2; k >= 0; k--) up[k] = Math.min(up[k], up[k + 1] - GAP);
  const tags = down.map((v, k) => (v + up[k]) / 2), shift = Math.max(0, 12 - tags[0]) - Math.max(0, tags.at(-1)! - floor + 2);
  tags.forEach((_, k) => { tags[k] += shift; });
  // Names of the bigger levels sit on their lines at the left, and move down when two would touch.
  const names = bigger.filter(b => inside(b.price)).sort((a, b) => b.price - a.price).map(b => ({ ...b, at: y(b.price) - 4 }));
  names.forEach((b, k) => { if (b.at < 10) b.at = y(b.price) + 13; if (k && b.at - names[k - 1].at < 14) b.at = Math.max(y(b.price) + 13, names[k - 1].at + 14); });
  const seen = at && bars[at.i] ? bars[at.i] : null, before = seen && all[hidden - back + at!.i - 1];
  const height = seen ? Math.min(Math.max(at!.y, 12), floor) : 0, onLeft = seen && x(at!.i) > (left + right) / 2;
  const point = (e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - left) / slot);
    setAt(i >= 0 && i <= last ? { i, y: e.clientY - r.top } : null);
  };
  return (
    <div ref={box} className="plot">
      {w > 0 && <svg width={w} height={h} role="img" aria-label={`Prices since ${day(bars[0].d)} with ${levels.map(l => `${l.name.toLowerCase()} ${rupees(l.price)}`).join(", ")}`}>
        {grid.map(g => <g key={g}><line x1={left} x2={right} y1={y(g)} y2={y(g)} stroke="#f0f0ec" /><text x={left - 8} y={y(g) + 4} textAnchor="end" fontSize={11} fill="#77797f">{axis(g, gap)}</text></g>)}
        {dates.map(i => <text key={i} x={x(i)} y={floor + 20} fontSize={11} fill="#77797f">{dated(i)}</text>)}
        {/* Each level is a zone: a faint band with its reference price as the line. */}
        {levels.map(l => { if (l.lo == null || l.hi == null || l.hi < lo || l.lo > hi) return null; const top = y(Math.min(l.hi, hi)); return <rect key={l.name} x={left} width={right - left} y={top} height={Math.max(1, y(Math.max(l.lo, lo)) - top)} fill={l.color} opacity={0.08} />; })}
        {/* The averages stay thin, light and behind the candles, which are the main thing on the chart. */}
        {lines.map(a => <polyline key={a.color} points={a.values.flatMap((v, i) => (Number.isFinite(v) ? [`${x(i)},${y(v)}`] : [])).join(" ")} fill="none" stroke={a.color} strokeWidth={1.1} opacity={0.65} strokeLinejoin="round" />)}
        {bars.map((b, i) => {
          const top = y(Math.max(b.o, b.c)), color = b.c >= b.o ? "#12905a" : "#d43d33";
          return <g key={b.d}><line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} /><rect x={x(i) - body / 2} width={body} y={top} height={Math.max(1, y(Math.min(b.o, b.c)) - top)} fill={color} /></g>;
        })}
        {levels.map((l, k) => <g key={l.name} opacity={inside(l.price) ? 1 : 0.45}>
          {inside(l.price) && <line x1={left} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeDasharray={l.price === now ? "1 3" : undefined} opacity={0.6} />}
          {inside(l.price) && <line x1={right} x2={right + 8} y1={y(l.price)} y2={tags[k]} stroke={l.color} opacity={0.4} />}
          {!narrow && <text x={right + 14} y={tags[k] + 5} fontSize={13} fontWeight={l.price === now ? 600 : 400} fill="#17181a">{l.name}</text>}
          <text x={narrow ? right + 12 : w - 58} y={tags[k] + (narrow ? 4 : 5)} textAnchor={narrow ? undefined : "end"} fontSize={narrow ? 12 : 14} fontWeight={600} fill={l.color}>{rupees(l.price)}</text>
          {!narrow && l.price !== now && <text x={w} y={tags[k] + 5} textAnchor="end" fontSize={12} fill="#66686d">{signed((l.price / now - 1) * 100)}</text>}
        </g>)}
        {names.map(b => <g key={b.label}>
          {!levels.some(l => l.price === b.price) && <line x1={left} x2={right} y1={y(b.price)} y2={y(b.price)} stroke={b.color} strokeDasharray="6 4" opacity={0.7} />}
          <text x={left + 2} y={b.at} fontSize={11} fill={b.color} stroke="#fff" strokeWidth={3} paintOrder="stroke">{b.label} {rupees(b.price)}</text>
        </g>)}
        {seen && <g>
          <line x1={x(at!.i)} x2={x(at!.i)} y1={0} y2={floor} stroke="#9aa0a6" strokeDasharray="2 3" />
          <line x1={left} x2={right} y1={height} y2={height} stroke="#9aa0a6" strokeDasharray="2 3" />
          <rect x={0} y={height - 10} width={left - 2} height={20} rx={4} fill="#17181a" />
          <text x={left - 8} y={height + 4} textAnchor="end" fontSize={11} fontWeight={600} fill="#fff">{axis(hi - ((height - 12) / (floor - 24)) * range, gap / 10)}</text>
        </g>}
      </svg>}
      {w > 0 && <div ref={scroller} className={scrolls ? "scroller drags" : "scroller"} tabIndex={scrolls ? 0 : undefined} role={scrolls ? "group" : undefined} aria-label={scrolls ? "Scroll the chart to earlier prices" : undefined}
        onScroll={e => { setAt(null); setScrolled(Math.max(0, hidden - Math.round(e.currentTarget.scrollLeft / slot))); }}
        onPointerDown={e => { if (e.pointerType !== "mouse") { if (at) setAt(null); else point(e); } if (scrolls && e.pointerType === "mouse") { drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft }; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; setAt(null); }}
        onPointerMove={e => {
          if (drag.current) { e.currentTarget.scrollLeft = drag.current.left - (e.clientX - drag.current.x); return setAt(null); }
          if (e.pointerType === "mouse") point(e); // On a phone, a tap shows the prices and the next tap hides them.
        }} onPointerLeave={e => { if (e.pointerType === "mouse") setAt(null); }}>
        <div style={{ width: w + hidden * slot }} />
      </div>}
      {/* The labels are drawn in the picture; these buttons lie over them. */}
      {w > 0 && levels.map((l, k) => l.id && <button key={l.id} type="button" className="level" aria-expanded={open === l.id} aria-label={`${l.name} ${rupees(l.price)}, reasons`} style={{ left: right + 8, width: TAG - 8, top: tags[k] - GAP / 2, height: GAP, color: l.color }} onClick={() => onOpen(l.id!)} />)}
      <div className="at mute small">{scrolls && w > 0 && `${utc(bars[0].d, { month: "short", year: "numeric" })} to ${utc(bars[last].d, { month: "short", year: "numeric" })}${back < hidden ? ". Drag for earlier prices." : ""}`}</div>
      {seen && <dl className="readout" style={{ top: Math.min(Math.max(0, at!.y - 60), Math.max(0, floor - 122)), ...(onLeft ? { right: w - x(at!.i) + 12 } : { left: x(at!.i) + 12 }) }}>
        <dt className="head">{when(seen.d)}</dt>
        {([["Open", seen.o], ["High", seen.h], ["Low", seen.l], ["Close", seen.c]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{exact(v)}</dd></div>)}
        {before && <div><dt>Change</dt><dd className={seen.c >= before.c ? "up" : "dn"}>{signed((seen.c / before.c - 1) * 100)}</dd></div>}
      </dl>}
    </div>
  );
}
