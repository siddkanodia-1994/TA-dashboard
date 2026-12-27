"use client";
import { useEffect, useState } from "react";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";
import { FLOOR, FRESH, pickRows, targetMove, usable, type Line, type Method, type Reading, type Wave3List } from "@/lib/wave3";

const rs = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const VIEWS: [Method, string][] = [["big", "Bigger picture"], ["swing12", "12% swings"], ["swing8", "8% swings"]];
/** Rows shown before "Show all". */
const FIRST = 40;
const DEFAULT_CAP = 1000, KEY = "wave3-min-cap", HIDDEN = "wave3-hidden-columns";
const STAGE: Record<Reading["stage"], string> = { turning: "no wave 1 yet", "wave 1": "wave 1 running", "wave 2": "wave 2 forming", "wave 3 possible": "wave 3 possible", "wave 3": "in wave 3", deep: "mostly given back", "wave 4": "wave 4 forming", "wave 5 possible": "wave 5 possible" };
const FIT: Record<Line["fit"], string> = { fits: "daily fits inside", refitted: "daily fits inside", conflict: "daily does not fit", unclear: "weekly gives no guide" };
const Read = ({ r }: { r: Reading | null }) => r ? <><span className={r.dir === "up" ? "up" : "dn"}>{r.dir === "up" ? "Up" : "Down"}</span><div className="mute small">{STAGE[r.stage]}</div></> : <>–</>;

type Dir = "up" | "down";
/** What a cell needs to know about the list it is in. */
type View = { method: Method; dir: Dir; started: boolean };
type Column = { id: string; /** Name in the column menu. */ name: string; head: (v: View) => string; /** Lists that have this column. All of them if left out. */ only?: (v: View) => boolean; cell: (r: Line, v: View) => React.ReactNode };
const isBig = (v: View) => v.method === "big";
const toGo = (x: number, r: Line) => `${Math.abs(100 * (x / r.price - 1)).toFixed(1)}% to go`;
const signed = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;
// The stock name is always shown. Every other column can be hidden.
const COLUMNS: Column[] = [
  { id: "mcap", name: "Market cap", head: () => "Market cap (₹ crore)", cell: r => rs(Math.round(r.mcap)) },
  { id: "price", name: "Price", head: () => "Price", cell: r => <>₹{rs(r.price)}</> },
  { id: "breakout", name: "Breakout or breakdown level", head: v => v.dir === "up" ? "Breakout level" : "Breakdown level", cell: (r, v) => <>₹{rs(r.setup.breakout)}{!v.started && <div className="mute small">{r.away <= 0 ? "at the level" : toGo(r.setup.breakout, r)}</div>}</> },
  { id: "early", name: "First sign", head: () => "First sign", only: v => isBig(v) && !v.started, cell: r => r.setup.early == null ? "–" : <>₹{rs(r.setup.early)}<div className="mute small">{toGo(r.setup.early, r)}</div></> },
  { id: "started", name: "Started", head: () => "Started", only: v => v.started, cell: (r, v) => { const d = r.setup.days; return <>{d === 0 ? "Latest day" : `${d} trading day${d === 1 ? "" : "s"} ago`}<div className={`${v.dir === "up" ? "up" : "dn"} small`}>{Math.abs(100 * (r.price / r.setup.breakout - 1)).toFixed(1)}% {v.dir === "up" ? "above breakout" : "below breakdown"}</div></>; } },
  { id: "stop", name: "Stop", head: () => "Stop", cell: (r, v) => <>₹{rs(r.setup.stop)}<div className={`${v.dir === "up" ? "dn" : "up"} small`}>{signed(100 * (r.setup.stop / r.price - 1))}</div></> },
  { id: "targets", name: "Targets", head: () => "Targets", cell: (r, v) => {
    const shown = r.setup.targets.filter(t => usable(t, r.price)), passed = r.setup.targets.filter(t => v.dir === "up" ? r.price >= t : r.price <= t).length;
    return <>{shown.length ? <>₹{shown.map(rs).join(" / ")}</> : <span className="mute">Too far to be useful</span>}{passed > 0 && <div className="mute small">{passed > 1 ? "both passed" : "first passed"}</div>}</>;
  } },
  { id: "upside", name: "Target upside or downside", head: v => v.dir === "up" ? "Target upside (average)" : "Target downside (average)", cell: (r, v) => { const x = targetMove(r); return x == null ? "–" : <span className={x * (v.dir === "up" ? 1 : -1) > 0 ? (v.dir === "up" ? "up" : "dn") : "mute"}>{signed(x)}</span>; } },
  { id: "back", name: "Wave 2 gave back", head: () => "Wave 2 gave back", cell: r => `${r.setup.back.toFixed(0)}%` },
  { id: "shape", name: "Wave 1 shape", head: () => "Wave 1 shape", only: isBig, cell: r => r.setup.five ? "Five waves" : <span className="mute">Not a clear five</span> },
  { id: "weekly", name: "Weekly count", head: () => "Weekly count", only: isBig, cell: r => <><Read r={r.weekly} /><div className={r.fit === "conflict" ? "dn small" : "mute small"}>{FIT[r.fit]}</div></> },
  { id: "page", name: "Stock page count", head: () => "Stock page count", only: v => !isBig(v), cell: r => <Read r={r.daily} /> },
];

function List({ lines, hidden, ...v }: View & { lines: Line[]; hidden: string[] }) {
  const [all, setAll] = useState(false), columns = COLUMNS.filter(c => (!c.only || c.only(v)) && !hidden.includes(c.id));
  if (!lines.length) return <p>No stock matches this limit.</p>;
  return <>
    <table className="wave3"><thead><tr><th>Stock</th>{columns.map(c => <th key={c.id}>{c.head(v)}</th>)}</tr></thead><tbody>
      {(all ? lines : lines.slice(0, FIRST)).map(r => <tr key={r.symbol}>
        <td><a href={`?s=${encodeURIComponent(r.symbol)}`}>{r.name}</a><div className="mute small">{r.symbol}</div>{r.demerged && <div className="dn small">Older prices scaled for a likely demerger. Check first.</div>}</td>
        {columns.map(c => <td key={c.id}>{c.cell(r, v)}</td>)}
      </tr>)}
    </tbody></table>
    {lines.length > FIRST && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${lines.length}`}</button>}
  </>;
}

export default function Wave3() {
  const [list, setList] = useState<Wave3List | null>(null), [err, setErr] = useState("");
  const [cap, setCap] = useState(String(DEFAULT_CAP)), [method, setMethod] = useState<Method>("big"), [dir, setDir] = useState<Dir>("up"), [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setCap(saved); const off = JSON.parse(localStorage.getItem(HIDDEN) ?? "[]"); if (Array.isArray(off)) setHidden(off.filter(x => COLUMNS.some(c => c.id === x))); } catch { /* storage can be blocked or hold something else */ }
    fetch("/api/wave3").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setList).catch(() => setErr("Could not load the wave 3 list."));
  }, []);
  const change = (v: string) => { setCap(v); try { localStorage.setItem(KEY, v); } catch { /* the limit still applies to this visit */ } };
  const hide = (ids: string[]) => { setHidden(ids); try { localStorage.setItem(HIDDEN, JSON.stringify(ids)); } catch { /* the choice still applies to this visit */ } };
  if (err) return <div className="card dn">{err}</div>;
  if (!list) return <div className="card">Loading the wave 3 list…</div>;
  const min = Math.max(FLOOR, Number(cap) || 0), up = dir === "up", big = method === "big", { about, started } = pickRows(list.rows, method, min, dir);
  const count = (d: Dir) => { const x = pickRows(list.rows, method, min, d); return x.about.length + x.started.length; };
  const past = (big ? record.waves.big.daily : record.waves.daily)[`wave 3 possible|${dir}`], entry = record.buy["Elliott wave 3 entry"], random = record.buy["Random day (benchmark)"];
  const end = up ? "high" : "low";
  return <>
    <section className="card">
      <h2>Wave 3 stocks, daily chart</h2>
      <div className="filters">
        <div className="tabs" role="group" aria-label="Direction">{([["up", "Rising"], ["down", "Falling"]] as const).map(([d, label]) => <button key={d} type="button" aria-pressed={dir === d} onClick={() => setDir(d)}>{label} ({count(d)})</button>)}</div>
        <label>Market cap above ₹ <input type="number" min={FLOOR} step={500} inputMode="numeric" value={cap} onChange={e => change(e.target.value)} /> crore</label>
        <div className="tabs" role="group" aria-label="Wave count">{VIEWS.map(([m, label]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{label}</button>)}</div>
      </div>
      <details className="columns">
        <summary>Columns{hidden.length > 0 && ` (${hidden.length} hidden)`}</summary>
        <div>{COLUMNS.map(c => <label key={c.id}><input type="checkbox" checked={!hidden.includes(c.id)} onChange={() => hide(hidden.includes(c.id) ? hidden.filter(x => x !== c.id) : [...hidden, c.id])} /> {c.name}</label>)}
          {hidden.length > 0 && <button type="button" className="more" onClick={() => hide([])}>Show all columns</button>}</div>
      </details>
      {Number(cap) < FLOOR && <div className="dn">The scan starts at ₹{FLOOR} crore, so that limit is used.</div>}
      <div className="mute">Prices: close of {day(list.asOf)}. {rs(list.scanned)} NSE and BSE stocks read. The list is renewed on weekdays after the close. {big ? "This is the daily count each stock’s page shows first, read inside the weekly count where one fits." : "This looks only at the latest three finished swings, so it can differ from the bigger count on the stock’s page, shown in the last column."}</div>
      <p className="warn">These are candidates to study, not {up ? "buy" : "sell"} signals. In past data, {up ? "upward" : "downward"} {big ? "counts" : "12% and 8% counts"} at the &ldquo;about to start&rdquo; stage passed the wave 1 {end} before failing {past.reached}% of the time, against {past.chance}% expected by chance.{past.reached < past.chance && <b> So this falling list has done worse than chance.</b>} That leaves out {Math.round(100 * (1 - past.decided / past.n))}% of cases, where neither happened within 120 trading days.{!big && up && ` In the 60 trading days after a breakout, stocks beat the average stock by ${entry.excess60} points, against ${random.excess60} after a random day.`} The test used today&rsquo;s Nifty 500 stocks in a mostly rising market{up && ", which flatters these figures"}. Smaller stocks were not tested.</p>
    </section>
    <section className="card">
      <h2>{up ? "Rising" : "Falling"}: about to start ({about.length})</h2>
      <p className="mute">Waves 1 and 2 look complete and price has turned {dir}, but it has not closed {up ? "above" : "below"} the wave 1 {end}. Nearest first.</p>
      <List key={dir + method} lines={about} hidden={hidden} started={false} method={method} dir={dir} />
    </section>
    <section className="card">
      <h2>{up ? "Rising" : "Falling"}: just started ({started.length})</h2>
      <p className="mute">Price closed {up ? "above" : "below"} the wave 1 {end} in the last {FRESH} trading days and is still {up ? "above" : "below"} it. Newest first.</p>
      <List key={dir + method} lines={started} hidden={hidden} started method={method} dir={dir} />
    </section>
    <div className="mute">Stop: the wave 2 {up ? "low" : "high"}. {big ? `First sign: the nearest swing ${end} ${up ? "above" : "below"} the price, an early hint before the ${up ? "breakout" : "breakdown"}. The stock page keeps the count alive until price ${up ? "falls below" : "rises above"} the start of wave 1, which is ${up ? "lower" : "higher"} than this stop.` : `The count fails ${up ? "below" : "above"} it.`} Targets: wave 3 at 1 and 1.618 times the size of wave 1. Target {up ? "upside" : "downside"}: from the price to the average of the two targets{up ? "" : ", left blank when either is more than 60% below the price"}. Market cap: from NSE&rsquo;s daily file, or AMFI&rsquo;s half-year average for stocks listed only on BSE, moved by the price since. Not covered: stocks with under 100 days of prices, and BSE-only stocks that listed after June 2026 or have too few trades on record. Not investment advice.</div>
  </>;
}
