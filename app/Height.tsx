"use client";
import { useEffect, useState } from "react";
import { TALL, tallLimits } from "@/lib/levels-chart";

/** Sets the height of the Levels chart: two buttons, or any number typed in. "Reset" goes back to a chart that fills the window. */
export default function Height({ tall, set }: { tall: number; set: (v: number) => void }) {
  const [text, setText] = useState(String(tall)); useEffect(() => setText(String(tall)), [tall]);
  const take = () => { const v = text.trim() === "" ? tall : tallLimits(Number(text)); set(v); setText(String(v)); };
  const step = (way: number) => set(tallLimits(way > 0 ? (Math.floor(tall / TALL.step) + 1) * TALL.step : (Math.ceil(tall / TALL.step) - 1) * TALL.step));
  return <span className="ranges height" role="group" aria-label="Height of the chart" title={`100% fills the window. A taller chart sets the lines further apart. Any number from ${TALL.least} to ${TALL.most}.`}>
    <button type="button" aria-label="Shorter chart" disabled={tall <= TALL.least} onClick={() => step(-1)}>−</button>
    <label>Height<input inputMode="numeric" aria-label="Height in percent" value={text} onChange={e => setText(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} onBlur={take} onKeyDown={e => { if (e.key === "Enter") take(); }} />%</label>
    <button type="button" aria-label="Taller chart" disabled={tall >= TALL.most} onClick={() => step(1)}>+</button>
    <button type="button" disabled={tall === TALL.first} title="Back to a chart that fills the window" onClick={() => set(TALL.first)}>Reset</button>
  </span>;
}
