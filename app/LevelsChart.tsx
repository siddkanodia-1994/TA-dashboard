"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import type { Bar } from "@/lib/engine/indicators";
import { day, rupees } from "@/lib/explain";

export type CardFrame = keyof Analysis["plans"];
export type Level = { name: string; price: number; color: string };
/** One value per bar, or NaN where the average has too little history. */
export type Average = { color: string; values: number[] };
const TAG_GAP = 22;
/** Pixels per candle. A period whose candles would get less than `least` opens on its latest ones at `wide` and scrolls back:
 *  on a computer about a year of days, two years of weeks or four years of months. */
const WIDTH: Record<CardFrame, { least: number; wide: number }> = { daily: { least: 2, wide: 2.3 }, weekly: { least: 5, wide: 5.5 }, monthly: { least: 9, wide: 11 } };
/** Phones fit weeks and months at this share of the width. */
const PHONE = 0.6;
const PER_MONTH: Record<CardFrame, number> = { daily: 21, weekly: 4.35, monthly: 1 };
const utc = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** Round steps for about four grid lines. */
const step = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 4)); return p * [1, 2, 5, 10].find(k => k * p >= range / 4)!; };

/** Prices with the summary card's levels. `levels` runs from the highest to the lowest. */
export default function LevelsChart({ bars: all, tf, levels, bigger, averages }: { bars: Bar[]; tf: CardFrame; levels: Level[]; bigger: { label: string; price: number; color: string }[]; averages: Average[] }) {
  const box = useRef<HTMLDivElement>(null), [{ w, h }, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; left: number } | null>(null), [scrolled, setScrolled] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const TAG = Math.max(...levels.map(l => rupees(l.price).length)) > 7 ? 74 : 62;
  const right = w - TAG, room = right - 8, fit = room / all.length, share = tf !== "daily" && w < 480 ? PHONE : 1;
  const scrolls = fit < WIDTH[tf].least * share, slot = scrolls ? WIDTH[tf].wide * share : fit;
  const view = scrolls ? Math.max(1, Math.floor(room / slot)) : all.length, hidden = all.length - view, back = Math.min(scrolled, hidden);
  const bars = all.slice(hidden - back, all.length - back), last = bars.length - 1, floor = h - (scrolls ? 34 : 24), body = Math.min(9, Math.max(1, slot * 0.65));
  // A new timeframe, period or width starts at the latest bar.
  useLayoutEffect(() => { setScrolled(0); setAt(null); if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth; }, [all, w]);
  // The price scale lets go of the levels over the first sixth of a screen, so that old, much lower prices stay readable.
  const lines = averages.map(a => ({ ...a, values: a.values.slice(hidden - back, all.length - back) })), drawn = lines.flatMap(a => a.values.filter(Number.isFinite)), marks = [...levels, ...bigger].map(l => l.price);
  const low = Math.min(...bars.map(b => b.l), ...drawn), high = Math.max(...bars.map(b => b.h), ...drawn), hold = Math.max(0, 1 - (6 * back) / view);
  const lo = low - hold * Math.max(0, low - Math.min(...marks)), hi = high + hold * Math.max(0, Math.max(...marks) - high), range = hi - lo || 1;
  const x = (i: number) => (i + 0.5) * slot, y = (p: number) => 12 + ((hi - p) / range) * (floor - 24), inside = (p: number) => p >= lo - range / 1e6 && p <= hi + range / 1e6;
  const gap = step(range), grid: number[] = []; for (let g = Math.ceil(lo / gap) * gap; g <= hi; g += gap) grid.push(g);
  // Date labels at a regular step of months, the smallest that leaves each one room. January shows the year.
  const month = (i: number) => +bars[i].d.slice(0, 4) * 12 + +bars[i].d.slice(5, 7) - 1;
  const every = [1, 2, 3, 6, 12, 24, 36].find(n => slot * PER_MONTH[tf] * n >= 46) ?? 60;
  const part = (i: number) => Math.floor(month(i) / every);
  const dates = bars.flatMap((_, i) => ((i ? part(i) !== part(i - 1) : month(0) % every === 0) ? [i] : [])).filter((i, k, a) => k || a.length < 2 || x(a[1]) - x(i) > 36);
  const dated = (i: number) => { const m = part(i) * every; return m % 12 ? utc(new Date(Date.UTC(0, m % 12)).toISOString(), { month: "short" }).slice(0, 3) : String(m / 12); };
  const monthOf = (d: string) => utc(d, { month: "long", year: "numeric" }), when = (d: string) => (tf === "daily" ? day(d) : tf === "weekly" ? `Week of ${day(d)}` : monthOf(d));
  // Price tags keep their order and never overlap, even when levels are close together.
  const tags = levels.map(l => Math.min(Math.max(y(l.price), 12), floor - 2));
  for (let k = 1; k < tags.length; k++) tags[k] = Math.max(tags[k], tags[k - 1] + TAG_GAP);
  for (let k = tags.length - 1; k >= 0; k--) tags[k] = Math.min(tags[k], k === tags.length - 1 ? floor - 2 : tags[k + 1] - TAG_GAP);
  // Names of the bigger levels sit on their lines at the left, and move down when two would touch.
  const names = bigger.filter(b => inside(b.price)).sort((a, b) => b.price - a.price).map(b => ({ ...b, at: y(b.price) - 4 }));
  names.forEach((b, k) => { if (b.at < 10) b.at = y(b.price) + 13; if (k && b.at - names[k - 1].at < 14) b.at = Math.max(y(b.price) + 13, names[k - 1].at + 14); });
  const n = (v: number) => rupees(v).slice(1), seen = at == null ? null : bars[at] ?? null;
  return (
    <div ref={box} className="plot">
      {w > 0 && <svg width={w} height={h} role="img" aria-label={`Prices since ${day(bars[0].d)} with ${levels.map(l => `${l.name.toLowerCase()} ${rupees(l.price)}`).join(", ")}`}>
        {grid.map(g => <line key={g} x1={0} x2={right} y1={y(g)} y2={y(g)} stroke="#f0f0ec" />)}
        {dates.map(i => <text key={i} x={x(i)} y={floor + 20} fontSize={11} fill="#77797f">{dated(i)}</text>)}
        {bars.map((b, i) => {
          const top = y(Math.max(b.o, b.c)), color = b.c >= b.o ? "#3a9d68" : "#c9554d";
          return <g key={b.d}><line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} /><rect x={x(i) - body / 2} width={body} y={top} height={Math.max(1, y(Math.min(b.o, b.c)) - top)} fill={color} /></g>;
        })}
        {lines.map(a => <polyline key={a.color} points={a.values.flatMap((v, i) => (Number.isFinite(v) ? [`${x(i)},${y(v)}`] : [])).join(" ")} fill="none" stroke={a.color} strokeWidth={1.5} strokeLinejoin="round" />)}
        {levels.map((l, k) => <g key={l.name} opacity={inside(l.price) ? 1 : 0.45}>
          {l.name !== "Price now" && inside(l.price) && <line x1={0} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} opacity={0.8} />}
          <rect x={right} y={tags[k] - 10} width={TAG} height={20} rx={4} fill={l.color} />
          <text x={right + TAG / 2} y={tags[k] + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{rupees(l.price)}</text>
        </g>)}
        {names.map(b => <g key={b.label}>
          {!levels.some(l => l.price === b.price) && <line x1={0} x2={right} y1={y(b.price)} y2={y(b.price)} stroke={b.color} strokeDasharray="6 4" opacity={0.7} />}
          <text x={2} y={b.at} fontSize={11} fill={b.color} stroke="#fff" strokeWidth={3} paintOrder="stroke">{b.label} {rupees(b.price)}</text>
        </g>)}
        {seen && <line x1={x(at!)} x2={x(at!)} y1={0} y2={floor} stroke="#9aa0a6" strokeDasharray="2 3" />}
        {seen && <circle cx={x(at!)} cy={y(seen.c)} r={4} fill="#17181a" stroke="#fff" strokeWidth={2} />}
      </svg>}
      {w > 0 && <div ref={scroller} className={scrolls ? "scroller drags" : "scroller"} tabIndex={scrolls ? 0 : undefined} role={scrolls ? "group" : undefined} aria-label={scrolls ? "Scroll the chart to earlier prices" : undefined}
        onScroll={e => setScrolled(Math.max(0, hidden - Math.round(e.currentTarget.scrollLeft / slot)))}
        onPointerDown={e => { if (scrolls && e.pointerType === "mouse" && e.nativeEvent.offsetY < floor + 24) { drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft }; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onPointerMove={e => {
          if (drag.current) { e.currentTarget.scrollLeft = drag.current.left - (e.clientX - drag.current.x); return setAt(null); }
          const k = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot); setAt(k >= 0 && k <= last ? k : null);
        }} onPointerLeave={() => setAt(null)}>
        <div style={{ width: w + hidden * slot }} />
      </div>}
      <div className="at mute small">{seen ? <>{when(seen.d)}: open {n(seen.o)}, high {n(seen.h)}, low {n(seen.l)}, close {n(seen.c)}</> : scrolls && w > 0 && `${utc(bars[0].d, { month: "short", year: "numeric" })} to ${utc(bars[last].d, { month: "short", year: "numeric" })}${back < hidden ? ". Drag for earlier prices." : ""}`}</div>
    </div>
  );
}
