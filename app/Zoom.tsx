"use client";
import { useEffect, useState } from "react";
import { ZOOM, zoomLimits } from "@/lib/levels-chart";

/** Sets the zoom of the price scale: two buttons, or any number typed in. "Fit" goes back to every line in view. */
export default function Zoom({ zoom, set }: { zoom: number; set: (v: number) => void }) {
  const [text, setText] = useState(String(zoom)); useEffect(() => setText(String(zoom)), [zoom]);
  const take = () => { const v = text.trim() === "" ? zoom : zoomLimits(Number(text)); set(v); setText(String(v)); };
  const step = (way: number) => set(zoomLimits(way > 0 ? (Math.floor(zoom / ZOOM.step) + 1) * ZOOM.step : (Math.ceil(zoom / ZOOM.step) - 1) * ZOOM.step));
  return <span className="ranges zoom" role="group" aria-label="Zoom of the prices" title={`100% fits every support and resistance line. Any number from ${ZOOM.least} to ${ZOOM.most}.`}>
    <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOM.least} onClick={() => step(-1)}>−</button>
    <label>Zoom<input inputMode="numeric" aria-label="Zoom in percent" value={text} onChange={e => setText(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} onBlur={take} onKeyDown={e => { if (e.key === "Enter") take(); }} />%</label>
    <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOM.most} onClick={() => step(1)}>+</button>
    <button type="button" disabled={zoom === ZOOM.first} title="Back to 100%, with every line in view" onClick={() => set(ZOOM.first)}>Fit</button>
  </span>;
}
