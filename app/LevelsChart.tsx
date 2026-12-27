"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import { day, rupees } from "@/lib/explain";

export type Level = { name: string; price: number; color: string };
const TAG_GAP = 22, AXIS = 24, DAYS = 125;
/** Round steps for about four grid lines. */
const step = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 4)); return p * [1, 2, 5, 10].find(k => k * p >= range / 4)!; };

/** Six months of closing prices with the summary card's levels. `levels` runs from the highest to the lowest. */
export default function LevelsChart({ bars: all, levels }: { bars: Analysis["charts"]["daily"]["bars"]; levels: Level[] }) {
  const box = useRef<HTMLDivElement>(null), [{ w, h }, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const TAG = Math.max(...levels.map(l => rupees(l.price).length)) > 7 ? 74 : 62;
  const bars = all.slice(-DAYS), last = bars.length - 1, right = w - TAG, floor = h - AXIS;
  const prices = [...bars.map(b => b.close), ...levels.map(l => l.price)], lo = Math.min(...prices), hi = Math.max(...prices), range = hi - lo || 1;
  const x = (i: number) => (i / last) * (right - 14), y = (p: number) => 12 + ((hi - p) / range) * (floor - 24);
  const gap = step(range), grid: number[] = []; for (let g = Math.ceil(lo / gap) * gap; g <= hi; g += gap) grid.push(g);
  // The first month is named only if the next name leaves it room.
  const months = bars.flatMap((b, i) => (!i || b.time.slice(0, 7) !== bars[i - 1].time.slice(0, 7) ? [i] : [])).filter((i, k, a) => k || a.length < 2 || x(a[1]) > 36);
  // Price tags keep their order and never overlap, even when levels are close together.
  const tags = levels.map(l => y(l.price));
  for (let k = 1; k < tags.length; k++) tags[k] = Math.max(tags[k], tags[k - 1] + TAG_GAP);
  for (let k = tags.length - 1; k >= 0; k--) tags[k] = Math.min(tags[k], k === tags.length - 1 ? floor - 2 : tags[k + 1] - TAG_GAP);
  const path = bars.map((b, i) => `${x(i)},${y(b.close)}`).join(" "), seen = at == null ? null : bars[at];
  return (
    <div ref={box} className="plot">
      {w > 0 && <svg width={w} height={h} role="img" aria-label={`Closing prices since ${day(bars[0].time)} with ${levels.map(l => `${l.name.toLowerCase()} ${rupees(l.price)}`).join(", ")}`}
        onPointerMove={e => { const k = Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left) / (right - 14)) * last); setAt(k >= 0 && k <= last ? k : null); }} onPointerLeave={() => setAt(null)}>
        <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#17181a" stopOpacity={0.1} /><stop offset="1" stopColor="#17181a" stopOpacity={0} /></linearGradient></defs>
        {grid.map(g => <line key={g} x1={0} x2={right} y1={y(g)} y2={y(g)} stroke="#f0f0ec" />)}
        {months.map(i => <text key={i} x={x(i)} y={h - 4} fontSize={11} fill="#77797f">{new Date(bars[i].time).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3)}</text>)}
        <polygon points={`0,${floor} ${path} ${x(last)},${floor}`} fill="url(#fade)" />
        <polyline points={path} fill="none" stroke="#2b2d31" strokeWidth={1.75} strokeLinejoin="round" />
        {levels.map((l, k) => <g key={l.name}>
          {l.name !== "Price now" && <line x1={0} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} opacity={0.8} />}
          <rect x={right} y={tags[k] - 10} width={TAG} height={20} rx={4} fill={l.color} />
          <text x={right + TAG / 2} y={tags[k] + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{rupees(l.price)}</text>
        </g>)}
        {seen && <line x1={x(at!)} x2={x(at!)} y1={0} y2={floor} stroke="#9aa0a6" strokeDasharray="2 3" />}
        <circle cx={x(at ?? last)} cy={y((seen ?? bars[last]).close)} r={4} fill="#17181a" stroke="#fff" strokeWidth={2} />
      </svg>}
      {seen && <div className="at mute small">{day(seen.time)}, close {rupees(seen.close)}</div>}
    </div>
  );
}
