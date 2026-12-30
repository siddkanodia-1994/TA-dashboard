"use client";
import { FRAMES, lookName, LOOKS, type LookBack } from "@/lib/look-back";
import Menu from "./Menu";

/** Picks how far back the bands look, for each timeframe. The page keeps the choice in the browser. */
export default function LookBackMenu({ look, tf, pick }: { look: LookBack; tf: keyof LookBack; pick: (l: LookBack) => void }) {
  return <Menu title={`Look-back: ${look[tf] ? `${look[tf]}Y` : "Full"}`} label="How far back the bands look">
    <p>Highs and lows from this period form the support and resistance bands.</p>
    {FRAMES.map(id => <label key={id} className="pick">{id[0].toUpperCase() + id.slice(1)}<select value={look[id]} onChange={e => pick({ ...look, [id]: Number(e.target.value) })}>{LOOKS.map(y => <option key={y} value={y}>{lookName(y)}</option>)}</select></label>)}
    <p>Each choice is saved in this browser.</p>
  </Menu>;
}
