"use client";
import { useEffect, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import { rupees, signed } from "@/lib/explain";
const FRAMES = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] as const;
const KEY = "average-weights", START = [40, 40, 20];
type Plan = NonNullable<Analysis["plans"]["daily"]>;
const ROWS: [string, (p: Plan) => number | null, "above" | "below"][] = [["Target 2", p => p.targets[1], "above"], ["Target 1", p => p.targets[0], "above"], ["Confirmation", p => p.trigger, "above"], ["Primary support", p => p.support, "below"], ["Major support", p => p.major, "below"]];
/** Every level of the three timeframes, with its distance from the price. Folded until it is clicked, on every visit (owner, 31 Dec 2026). */
export default function LevelsLedger({ data }: { data: Analysis }) {
  // Weights of the average, kept in the browser. They need not add up to 100: each counts as its share of the total.
  const [custom, setCustom] = useState(false), [weights, setWeights] = useState<number[]>(START);
  useEffect(() => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (x && Array.isArray(x.weights) && x.weights.length === 3 && x.weights.every((w: unknown) => typeof w === "number" && w >= 0 && w <= 100)) { setWeights(x.weights); setCustom(x.custom === true); } } catch { /* storage can be blocked */ } }, []);
  const save = (on: boolean, next: number[]) => { setCustom(on); setWeights(next); try { localStorage.setItem(KEY, JSON.stringify({ custom: on, weights: next })); } catch { /* the weights still apply to this visit */ } };
  const total = weights.reduce((a, b) => a + b, 0), use = custom && total > 0 ? weights : [1, 1, 1], sum = use.reduce((a, b) => a + b, 0), count = use.filter(w => w > 0).length;
  const share = use.map(w => `${Math.round(w / sum * 100)}%`).join(" / ");
  const cells = (read: (p: Plan) => number | null) => FRAMES.map(([id]) => { const p = data.plans[id], v = p && read(p); return [id, v ?? null] as const; });
  /** The weighted average of the timeframes that have the value, and how many do. */
  const mean = (list: readonly (readonly [string, number | null])[]) => { const v = list.flatMap(([, x], i) => (x == null || !Number.isFinite(x) || !use[i] ? [] : [[x, use[i]]])), w = v.reduce((a, b) => a + b[1], 0); return { n: v.length, value: w ? v.reduce((a, b) => a + b[0] * b[1], 0) / w : null }; };
  const few = (n: number) => n > 0 && n < count && <span className="mute small"> {n} of {count}</span>;
  const pair = (id: string, v: number | null, n = count) => { const d = v == null ? null : (v / data.price - 1) * 100, c = id === "avg" ? " avg" : ""; return [<td key={id} className={c}>{v == null ? "–" : rupees(v)}{few(n)}</td>, <td key={id + "d"} className={`chg${c}`}>{d != null && <span className={`pl-chg pl-chg--${d >= 0 ? "pos" : "neg"}`}>{signed(d)}</span>}</td>]; };
  const row = ([name, read]: (typeof ROWS)[number]) => { const list = cells(read), m = mean(list); return <tr key={name}><th scope="row">{name}</th>{list.flatMap(([id, v]) => pair(id, v))}{pair("avg", m.value, m.n)}</tr>; };
  const rr = [mean(cells(p => p.rr)), mean(cells(p => p.rr2))];
  return <details className="card ledger fold">
    <summary><h2>Levels table <span>₹ · distance from the price of {rupees(data.price)}</span></h2></summary>
    <div className="weights">
      <span>Average weights</span>
      <div className="segments" role="group" aria-label="Average weights"><button type="button" aria-pressed={!custom} onClick={() => save(false, weights)}>Equal</button><button type="button" aria-pressed={custom} onClick={() => save(true, weights)}>Custom</button></div>
      {custom && FRAMES.map(([id, label], i) => <label key={id}>{label}<input type="number" inputMode="numeric" min={0} max={100} step={5} value={weights[i]} onFocus={e => e.target.select()} onChange={e => save(true, weights.map((w, k) => (k === i ? Math.min(100, Math.max(0, Math.round(Number(e.target.value)) || 0)) : w)))} />%</label>)}
      {custom && total !== 100 && <span className="mute" role="status">{total ? `Adds up to ${total}%, so counted as ${share}.` : "All are zero, so equal weights are used."}</span>}
    </div>
    <div className="scroll"><table>
      <thead><tr><th rowSpan={2}>Level</th>{FRAMES.map(([id, label]) => <th key={id} colSpan={2}>{label}</th>)}<th colSpan={2}>Average{custom && total > 0 && <span className="shares">{share}</span>}</th></tr><tr>{FRAMES.flatMap(([id]) => [<th key={id}>Price</th>, <th key={id + "d"}>Away</th>])}<th>Price</th><th>Upside</th></tr></thead>
      <tbody>{ROWS.slice(0, 3).map(row)}<tr className="now"><th scope="row">Price now</th><td colSpan={8}>{rupees(data.price)}</td></tr>{ROWS.slice(3).map(row)}
        <tr><th scope="row">Reward to risk, target 1 / 2</th>{FRAMES.map(([id]) => { const p = data.plans[id]; return <td key={id} colSpan={2}>{p ? `${p.rr.toFixed(1)} / ${p.rr2.toFixed(1)}` : "–"}</td>; })}<td colSpan={2} className="avg">{rr[0].value != null && rr[1].value != null ? `${rr[0].value.toFixed(1)} / ${rr[1].value.toFixed(1)}` : "–"}{few(rr[0].n)}</td></tr></tbody>
    </table></div>
    <p className="mute small">These levels follow their own rules, so a support here can differ from the bands on the chart.</p>
  </details>;
}
