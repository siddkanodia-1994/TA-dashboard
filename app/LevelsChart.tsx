"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import { day } from "@/lib/explain";

const f = (x: number) => "₹" + x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const pct = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;
const LABELS = 106, PAD = 12, GAP = 32;

/** The summary card's levels on a small daily price chart. A dot marks the swing high or low that sets a level. */
export default function LevelsChart({ data }: { data: Analysis }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const { price, levelDates: from } = data, all = data.charts.daily.bars;
  const levels = [
    { name: "Target 2", price: data.targets[1], date: from.targets[1], color: "#2456c7" }, { name: "Target 1", price: data.targets[0], date: from.targets[0], color: "#2456c7" },
    { name: "Confirmation", price: data.trigger, date: from.trigger, color: "#137a43" }, { name: "Price now", price, date: null, color: "#17181a" },
    { name: "Support", price: data.support, date: from.support, color: "#b3261e" },
  ];
  // About six months, or up to a year when that brings in the swings behind the levels.
  const ages = levels.flatMap(l => (l.date ? [all.length - all.findIndex(b => b.time === l.date)] : [])).filter(n => n <= 250);
  const bars = all.slice(-Math.max(120, ...ages.map(n => n + 8)));
  const { w, h } = size, right = w - LABELS, prices = [...bars.flatMap(b => [b.low, b.high]), ...levels.map(l => l.price)];
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const x = (i: number) => 4 + (i / (bars.length - 1)) * (right - 12), y = (p: number) => PAD + ((hi - p) / (hi - lo || 1)) * (h - 2 * PAD);
  // Labels keep their order and at least GAP between them, so close levels stay readable.
  const spots = levels.map(l => y(l.price));
  spots.forEach((_, k) => { spots[k] = Math.max(spots[k], k ? spots[k - 1] + GAP : 14); });
  for (let k = spots.length - 1; k >= 0; k--) spots[k] = Math.min(spots[k], k === spots.length - 1 ? h - 16 : spots[k + 1] - GAP);
  const seen = at == null ? null : bars[Math.min(at, bars.length - 1)];
  const projected = data.targets.filter((_, k) => !from.targets[k]).length, dots = levels.some(l => l.date && l.date >= bars[0].time);
  return (
    <section className="card levels-chart">
      <h2>Levels on the chart</h2>
      <div className="mute small">{seen ? `${day(seen.time)}: close ${f(seen.close)}, low ${f(seen.low)}, high ${f(seen.high)}` : `Daily prices since ${day(bars[0].time)}`}</div>
      <div ref={box} className="plot">
        {w > 0 && <svg width={w} height={h} role="img" aria-label={`Daily price with ${levels.map(l => `${l.name.toLowerCase()} ${f(l.price)}`).join(", ")}`}
          onPointerMove={e => { const k = Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - 4) / (right - 12)) * (bars.length - 1)); setAt(k >= 0 && k < bars.length ? k : null); }} onPointerLeave={() => setAt(null)}>
          <rect x={0} width={right} y={0} height={y(data.trigger)} fill="#137a43" opacity={0.06} />
          <rect x={0} width={right} y={y(data.support)} height={h - y(data.support)} fill="#b3261e" opacity={0.06} />
          {bars.map((b, i) => <line key={b.time} x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke="#c9cace" />)}
          <polyline points={bars.map((b, i) => `${x(i)},${y(b.close)}`).join(" ")} fill="none" stroke="#55575c" strokeWidth={1.5} strokeLinejoin="round" />
          {seen && <line x1={x(at!)} x2={x(at!)} y1={0} y2={h} stroke="#9aa0a6" strokeDasharray="2 3" />}
          {levels.map((l, k) => {
            const i = l.date ? bars.findIndex(b => b.time === l.date) : -1, now = l.name === "Price now", change = (l.price / price - 1) * 100;
            return <g key={l.name}>
              {!now && <line x1={i >= 0 ? x(i) : 0} x2={right} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeWidth={1.5} strokeDasharray="5 4" />}
              <polyline points={`${now ? x(bars.length - 1) : right},${y(l.price)} ${right},${y(l.price)} ${right + 8},${spots[k]}`} fill="none" stroke={l.color} />
              {(now || i >= 0) && <circle cx={x(now ? bars.length - 1 : i)} cy={y(l.price)} r={4} fill={l.color} stroke="#fff" strokeWidth={2} />}
              <line x1={right + 9} x2={right + 9} y1={spots[k] - 13} y2={spots[k] + 13} stroke={l.color} strokeWidth={3} />
              <text x={right + 16} y={spots[k] - 3} fontSize={11} fill="#66686d">{l.name}</text>
              <text x={right + 16} y={spots[k] + 11} fontSize={13} fontWeight={600} fill="#17181a">{f(l.price)}{!now && <tspan fontSize={11} fontWeight={400} fill="#66686d"> {pct(change)}</tspan>}</text>
            </g>;
          })}
        </svg>}
      </div>
      <div className="mute small">{dots ? "A dot marks the past high or low that sets a level. " : ""}{projected === 2 ? "Both targets are projected, because no recent past high is far enough above." : projected ? "Target 2 is projected, because no recent past high is far enough above target 1." : ""}</div>
    </section>
  );
}
