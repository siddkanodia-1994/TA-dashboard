"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import type { Bar } from "@/lib/engine/indicators";
import { day, rupees } from "@/lib/explain";

export type CardFrame = keyof Analysis["plans"];
export type Level = { name: string; price: number; color: string };
const TAG_GAP = 22, AXIS = 24;
/** Candles closer together than this many pixels would blur, so neighbours are joined into one. */
const THIN = 2;
const UNIT: Record<CardFrame, string> = { daily: "trading days", weekly: "weeks", monthly: "months" };
type Candle = Bar & { to: string };
/** Joins every `n` bars into one candle, counted back from the latest bar. */
function join(bars: Bar[], n: number): Candle[] {
  const out: Candle[] = [];
  for (let end = bars.length; end > 0; end -= n) {
    const g = bars.slice(Math.max(0, end - n), end);
    out.unshift({ d: g[0].d, to: g.at(-1)!.d, o: g[0].o, h: Math.max(...g.map(b => b.h)), l: Math.min(...g.map(b => b.l)), c: g.at(-1)!.c, v: 0 });
  }
  return out;
}
const utc = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** Round steps for about four grid lines. */
const step = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 4)); return p * [1, 2, 5, 10].find(k => k * p >= range / 4)!; };

/** Prices with the summary card's levels. `levels` runs from the highest to the lowest. */
export default function LevelsChart({ bars: source, tf, levels }: { bars: Bar[]; tf: CardFrame; levels: Level[] }) {
  const box = useRef<HTMLDivElement>(null), [{ w, h }, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const TAG = Math.max(...levels.map(l => rupees(l.price).length)) > 7 ? 74 : 62;
  const right = w - TAG, floor = h - AXIS, size = Math.max(1, Math.ceil((source.length * THIN) / Math.max(right - 8, THIN)));
  const bars = useMemo(() => join(source, size), [source, size]), last = bars.length - 1, slot = (right - 8) / bars.length, body = Math.min(9, Math.max(1, slot * 0.65));
  const prices = [...bars.flatMap(b => [b.l, b.h]), ...levels.map(l => l.price)], lo = Math.min(...prices), hi = Math.max(...prices), range = hi - lo || 1;
  const x = (i: number) => (i + 0.5) * slot, y = (p: number) => 12 + ((hi - p) / range) * (floor - 24);
  const gap = step(range), grid: number[] = []; for (let g = Math.ceil(lo / gap) * gap; g <= hi; g += gap) grid.push(g);
  // Date labels at a regular step of months, the smallest that leaves each one room. January shows the year.
  const month = (i: number) => +bars[i].d.slice(0, 4) * 12 + +bars[i].d.slice(5, 7) - 1;
  const every = [1, 2, 3, 6, 12, 24, 36].find(n => (right / (month(last) - month(0) + 1)) * n >= 46) ?? 60;
  const part = (i: number) => Math.floor(month(i) / every);
  const dates = bars.flatMap((_, i) => ((i ? part(i) !== part(i - 1) : month(0) % every === 0) ? [i] : [])).filter((i, k, a) => k || a.length < 2 || x(a[1]) - x(i) > 36);
  const dated = (i: number) => { const m = part(i) * every; return m % 12 ? utc(new Date(Date.UTC(0, m % 12)).toISOString(), { month: "short" }).slice(0, 3) : String(m / 12); };
  const monthOf = (d: string) => utc(d, { month: "long", year: "numeric" });
  const when = (b: Candle) => (tf === "monthly" ? (size > 1 ? `${monthOf(b.d)} to ${monthOf(b.to)}` : monthOf(b.d)) : size > 1 ? `${day(b.d)} to ${day(b.to)}` : tf === "weekly" ? `Week of ${day(b.d)}` : day(b.d));
  // Price tags keep their order and never overlap, even when levels are close together.
  const tags = levels.map(l => y(l.price));
  for (let k = 1; k < tags.length; k++) tags[k] = Math.max(tags[k], tags[k - 1] + TAG_GAP);
  for (let k = tags.length - 1; k >= 0; k--) tags[k] = Math.min(tags[k], k === tags.length - 1 ? floor - 2 : tags[k + 1] - TAG_GAP);
  const n = (v: number) => rupees(v).slice(1), seen = at == null ? null : bars[at] ?? null;
  return (
    <div ref={box} className="plot">
      {w > 0 && <svg width={w} height={h} role="img" aria-label={`Prices since ${day(bars[0].d)} with ${levels.map(l => `${l.name.toLowerCase()} ${rupees(l.price)}`).join(", ")}`}
        onPointerMove={e => { const k = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot); setAt(k >= 0 && k <= last ? k : null); }} onPointerLeave={() => setAt(null)}>
        {grid.map(g => <line key={g} x1={0} x2={right} y1={y(g)} y2={y(g)} stroke="#f0f0ec" />)}
        {dates.map(i => <text key={i} x={x(i)} y={h - 4} fontSize={11} fill="#77797f">{dated(i)}</text>)}
        {bars.map((b, i) => {
          const top = y(Math.max(b.o, b.c)), color = b.c >= b.o ? "#3a9d68" : "#c9554d";
          return <g key={b.d}><line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} /><rect x={x(i) - body / 2} width={body} y={top} height={Math.max(1, y(Math.min(b.o, b.c)) - top)} fill={color} /></g>;
        })}
        {levels.map((l, k) => <g key={l.name}>
          {l.name !== "Price now" && <line x1={0} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} opacity={0.8} />}
          <rect x={right} y={tags[k] - 10} width={TAG} height={20} rx={4} fill={l.color} />
          <text x={right + TAG / 2} y={tags[k] + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{rupees(l.price)}</text>
        </g>)}
        {seen && <line x1={x(at!)} x2={x(at!)} y1={0} y2={floor} stroke="#9aa0a6" strokeDasharray="2 3" />}
        {seen && <circle cx={x(at!)} cy={y(seen.c)} r={4} fill="#17181a" stroke="#fff" strokeWidth={2} />}
      </svg>}
      <div className="at mute small">{seen ? <>{when(seen)}: open {n(seen.o)}, high {n(seen.h)}, low {n(seen.l)}, close {n(seen.c)}</> : size > 1 && w > 0 && `Each candle covers ${size} ${UNIT[tf]}`}</div>
    </div>
  );
}
