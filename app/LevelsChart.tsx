"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import type { Bar } from "@/lib/engine/indicators";
import { day, rupees } from "@/lib/explain";

export type CardFrame = keyof Analysis["plans"];
export type Level = { name: string; price: number; color: string };
const TAG_GAP = 22, AXIS = 24;
/** Candles closer together than this many pixels would blur, so a closing line is drawn instead. */
const THIN = 2;
const utc = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** Round steps for about four grid lines. */
const step = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 4)); return p * [1, 2, 5, 10].find(k => k * p >= range / 4)!; };

/** Prices with the summary card's levels. `levels` runs from the highest to the lowest. */
export default function LevelsChart({ bars, tf, levels }: { bars: Bar[]; tf: CardFrame; levels: Level[] }) {
  const box = useRef<HTMLDivElement>(null), [{ w, h }, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const TAG = Math.max(...levels.map(l => rupees(l.price).length)) > 7 ? 74 : 62;
  const last = bars.length - 1, right = w - TAG, floor = h - AXIS;
  const slot = (right - 8) / bars.length, candles = slot >= THIN, body = Math.min(9, Math.max(1, slot * 0.65));
  const prices = [...bars.flatMap(b => (candles ? [b.l, b.h] : [b.c])), ...levels.map(l => l.price)], lo = Math.min(...prices), hi = Math.max(...prices), range = hi - lo || 1;
  const x = (i: number) => (i + 0.5) * slot, y = (p: number) => 12 + ((hi - p) / range) * (floor - 24);
  const gap = step(range), grid: number[] = []; for (let g = Math.ceil(lo / gap) * gap; g <= hi; g += gap) grid.push(g);
  // Date labels at a regular step of months, the smallest that leaves each one room. January shows the year.
  const month = (i: number) => +bars[i].d.slice(0, 4) * 12 + +bars[i].d.slice(5, 7) - 1;
  const every = [1, 2, 3, 6, 12, 24, 36].find(n => (right / (month(last) - month(0) + 1)) * n >= 46) ?? 60;
  const dates = bars.flatMap((_, i) => (month(i) % every === 0 && (!i || month(i) !== month(i - 1)) ? [i] : [])).filter((i, k, a) => k || a.length < 2 || x(a[1]) - x(i) > 36);
  const when = (d: string) => (tf === "daily" ? day(d) : tf === "weekly" ? `Week of ${day(d)}` : utc(d, { month: "long", year: "numeric" }));
  // Price tags keep their order and never overlap, even when levels are close together.
  const tags = levels.map(l => y(l.price));
  for (let k = 1; k < tags.length; k++) tags[k] = Math.max(tags[k], tags[k - 1] + TAG_GAP);
  for (let k = tags.length - 1; k >= 0; k--) tags[k] = Math.min(tags[k], k === tags.length - 1 ? floor - 2 : tags[k + 1] - TAG_GAP);
  const n = (v: number) => rupees(v).slice(1), path = bars.map((b, i) => `${x(i)},${y(b.c)}`).join(" "), seen = at == null ? null : bars[at] ?? null;
  return (
    <div ref={box} className="plot">
      {w > 0 && <svg width={w} height={h} role="img" aria-label={`Prices since ${day(bars[0].d)} with ${levels.map(l => `${l.name.toLowerCase()} ${rupees(l.price)}`).join(", ")}`}
        onPointerMove={e => { const k = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot); setAt(k >= 0 && k <= last ? k : null); }} onPointerLeave={() => setAt(null)}>
        <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#17181a" stopOpacity={0.1} /><stop offset="1" stopColor="#17181a" stopOpacity={0} /></linearGradient></defs>
        {grid.map(g => <line key={g} x1={0} x2={right} y1={y(g)} y2={y(g)} stroke="#f0f0ec" />)}
        {dates.map(i => <text key={i} x={x(i)} y={h - 4} fontSize={11} fill="#77797f">{month(i) % 12 ? utc(bars[i].d, { month: "short" }).slice(0, 3) : bars[i].d.slice(0, 4)}</text>)}
        {candles ? bars.map((b, i) => {
          const top = y(Math.max(b.o, b.c)), color = b.c >= b.o ? "#3a9d68" : "#c9554d";
          return <g key={b.d}><line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} /><rect x={x(i) - body / 2} width={body} y={top} height={Math.max(1, y(Math.min(b.o, b.c)) - top)} fill={color} /></g>;
        }) : <>
          <polygon points={`${x(0)},${floor} ${path} ${x(last)},${floor}`} fill="url(#fade)" />
          <polyline points={path} fill="none" stroke="#2b2d31" strokeWidth={1.5} strokeLinejoin="round" />
        </>}
        {levels.map((l, k) => <g key={l.name}>
          {l.name !== "Price now" && <line x1={0} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} opacity={0.8} />}
          <rect x={right} y={tags[k] - 10} width={TAG} height={20} rx={4} fill={l.color} />
          <text x={right + TAG / 2} y={tags[k] + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{rupees(l.price)}</text>
        </g>)}
        {seen && <line x1={x(at!)} x2={x(at!)} y1={0} y2={floor} stroke="#9aa0a6" strokeDasharray="2 3" />}
        {(seen || !candles) && <circle cx={x(at ?? last)} cy={y((seen ?? bars[last]).c)} r={4} fill="#17181a" stroke="#fff" strokeWidth={2} />}
      </svg>}
      {seen && <div className="at mute small">{when(seen.d)}: open {n(seen.o)}, high {n(seen.h)}, low {n(seen.l)}, close {n(seen.c)}</div>}
    </div>
  );
}
