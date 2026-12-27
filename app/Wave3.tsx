"use client";
import { useEffect, useRef, useState } from "react";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";
import { FLOOR, FRESH, pickRows, sortLines, targetMove, usable, type Line, type Method, type Reading, type SortValue, type Wave3List } from "@/lib/wave3";

const rs = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const VIEWS: [Method, string][] = [["big", "Bigger picture"], ["swing12", "Latest 12% swings"], ["swing8", "Latest 8% swings"]];
/** Rows shown before "Show all". */
const FIRST = 40;
const DEFAULT_CAP = 1000, KEY = "wave3-min-cap", HIDDEN = "wave3-hidden-columns", SORT = "wave3-sort";
/** Columns that start hidden, to keep the table easy to read. */
const START_HIDDEN = ["back", "shape"];
const STAGE: Record<Reading["stage"], string> = { turning: "no wave 1 yet", "wave 1": "wave 1 running", "wave 2": "wave 2 forming", "wave 3 possible": "wave 3 possible", "wave 3": "in wave 3", deep: "mostly given back", "wave 4": "wave 4 forming", "wave 5 possible": "wave 5 possible" };
const Read = ({ r }: { r: Reading | null }) => r ? <><span className={r.dir === "up" ? "up" : "dn"}>{r.dir === "up" ? "Up" : "Down"}</span><div className="mute small">{STAGE[r.stage]}</div></> : <>–</>;
/** "360 ONE WAM LIMITED" reads better as "360 ONE WAM". */
const short = (name: string) => name.replace(/[\s,]+(limited|ltd)\.?$/i, "");
const listing = (symbol: string) => `${symbol.replace(/(-SM)?\.(NS|BO)$/, "")} · ${symbol.endsWith(".BO") ? "BSE" : symbol.includes("-SM.") ? "NSE SME" : "NSE"}`;

type Dir = "up" | "down";
/** What a cell needs to know about the list it is in. */
type View = { method: Method; dir: Dir; started: boolean };
type Column = { id: string; /** Text columns align left, figures right. */ text?: true; /** Name in the column menu. */ name: string; head: (v: View) => string; /** What the column sorts by. Percentages sort by their size, so the same order makes sense for rising and falling stocks. */ sort: (r: Line, v: View) => SortValue; /** Says so when that is not the first figure in the cell. */ by?: (v: View) => string | undefined; /** The first click sorts from the largest down. */ large?: true; /** Lists that have this column. All of them if left out. */ only?: (v: View) => boolean; cell: (r: Line, v: View) => React.ReactNode };
/** The column a list is sorted by, and whether from the smallest up. */
type Sort = { id: string; up: boolean };
type Sorts = { about: Sort; started: Sort };
/** Nearest to the breakout first, and newest first. */
const START_SORT: Sorts = { about: { id: "breakout", up: true }, started: { id: "started", up: true } };
const away = (x: number, r: Line) => Math.abs(x / r.price - 1);
const reading = (r: Reading | null) => r && `${r.dir === "up" ? 0 : 1} ${STAGE[r.stage]}`;
const isBig = (v: View) => v.method === "big";
const toGo = (x: number, r: Line) => `${Math.abs(100 * (x / r.price - 1)).toFixed(1)}% to go`;
const signed = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;
// The stock name is always shown. Every other column can be hidden.
const COLUMNS: Column[] = [
  { id: "mcap", name: "Market cap", head: () => "Market cap, ₹ cr", large: true, sort: r => r.mcap, cell: r => rs(Math.round(r.mcap)) },
  { id: "price", name: "Price", head: () => "Price", large: true, sort: r => r.price, cell: r => <>₹{rs(r.price)}</> },
  { id: "breakout", name: "Breakout or breakdown level", head: v => v.dir === "up" ? "Breakout" : "Breakdown", sort: (r, v) => v.started ? r.setup.breakout : r.away, by: v => v.started ? undefined : "% to go", cell: (r, v) => <>₹{rs(r.setup.breakout)}{!v.started && <div className="mute small">{r.away <= 0 ? "at the level" : toGo(r.setup.breakout, r)}</div>}</> },
  { id: "early", name: "First sign", head: () => "First sign", sort: r => r.setup.early == null ? null : away(r.setup.early, r), by: () => "% to go", only: v => isBig(v) && !v.started, cell: r => r.setup.early == null ? "–" : <>₹{rs(r.setup.early)}<div className="mute small">{toGo(r.setup.early, r)}</div></> },
  { id: "started", name: "Started", head: () => "Started", sort: r => r.setup.days, only: v => v.started, cell: (r, v) => { const d = r.setup.days; return <>{d === 0 ? "Latest day" : `${d} day${d === 1 ? "" : "s"} ago`}<div className={`${v.dir === "up" ? "up" : "dn"} small`}>{Math.abs(100 * (r.price / r.setup.breakout - 1)).toFixed(1)}% {v.dir === "up" ? "above" : "below"}</div></>; } },
  { id: "stop", name: "Stop", head: () => "Stop", sort: r => away(r.setup.stop, r), by: () => "distance from the price", cell: (r, v) => <>₹{rs(r.setup.stop)}<div className={`${v.dir === "up" ? "dn" : "up"} small`}>{signed(100 * (r.setup.stop / r.price - 1))}</div></> },
  { id: "targets", name: "Targets", head: () => "Targets", large: true, sort: r => r.setup.targets.find(t => usable(t, r.price)) ?? null, by: () => "the first target", cell: (r, v) => {
    const shown = r.setup.targets.filter(t => usable(t, r.price)), passed = r.setup.targets.filter(t => v.dir === "up" ? r.price >= t : r.price <= t).length;
    return <>{shown.length ? <>₹{shown.map(rs).join(" / ")}</> : <span className="mute">Too far</span>}{passed > 0 && <div className="mute small">{passed > 1 ? "both passed" : "first passed"}</div>}</>;
  } },
  { id: "upside", name: "Target upside or downside", head: v => v.dir === "up" ? "Avg. upside" : "Avg. downside", large: true, sort: (r, v) => { const x = targetMove(r); return x == null ? null : v.dir === "up" ? x : -x; }, cell: (r, v) => { const x = targetMove(r); return x == null ? "–" : <span className={x * (v.dir === "up" ? 1 : -1) > 0 ? (v.dir === "up" ? "up" : "dn") : "mute"}>{signed(x)}</span>; } },
  { id: "back", name: "Wave 2 pullback", head: () => "Wave 2 pullback", large: true, sort: r => r.setup.back, cell: r => `${r.setup.back.toFixed(0)}%` },
  { id: "shape", text: true, name: "Wave 1 shape", head: () => "Wave 1 shape", sort: r => r.setup.five ? 0 : 1, only: isBig, cell: r => r.setup.five ? "Five waves" : <span className="mute">Not a clear five</span> },
  { id: "weekly", text: true, name: "Weekly count", head: () => "Weekly count", sort: r => reading(r.weekly), only: isBig, cell: r => <><Read r={r.weekly} />{r.fit === "conflict" && <div className="dn small">daily does not fit</div>}</> },
  { id: "page", text: true, name: "Stock page count", head: () => "Stock page count", sort: r => reading(r.daily), only: v => !isBig(v), cell: r => <Read r={r.daily} /> },
];

const STOCK: Pick<Column, "id" | "head" | "sort" | "by" | "large"> = { id: "stock", head: () => "Stock", sort: r => short(r.name).toLowerCase() };

function List({ lines, hidden, sort, setSort, ...v }: View & { lines: Line[]; hidden: string[]; sort: Sort; setSort: (s: Sort) => void }) {
  const [all, setAll] = useState(false), columns = COLUMNS.filter(c => (!c.only || c.only(v)) && !hidden.includes(c.id));
  // A list sorted by a column that is hidden, or that it does not have, goes back to its usual order.
  const by = [STOCK, ...columns].find(c => c.id === sort.id), rows = by ? sortLines(lines, r => by.sort(r, v), sort.up) : lines;
  const head = (c: typeof STOCK, text?: boolean) => {
    const on = c === by, note = c.by?.(v);
    return <th key={c.id} className={text ? "text" : undefined} aria-sort={on ? (sort.up ? "ascending" : "descending") : undefined}>
      <button type="button" title={`Sort by ${note ?? c.head(v).toLowerCase()}`} onClick={() => setSort({ id: c.id, up: on ? !sort.up : !c.large })}>{c.head(v)}<span aria-hidden>{on ? (sort.up ? "▲" : "▼") : "↕"}</span></button></th>;
  };
  if (!lines.length) return <p>No stock matches this limit.</p>;
  return <>
    <div className="scroll"><table className="wave3"><thead><tr>{head(STOCK, true)}{columns.map(c => head(c, c.text))}</tr></thead><tbody>
      {(all ? rows : rows.slice(0, FIRST)).map(r => <tr key={r.symbol}>
        <td><a href={`?s=${encodeURIComponent(r.symbol)}`} title={r.name}>{short(r.name)}</a><div className="mute small">{listing(r.symbol)}</div>{r.demerged && <div className="dn small">Likely demerger: check older prices</div>}</td>
        {columns.map(c => <td key={c.id} className={c.text && "text"}>{c.cell(r, v)}</td>)}
      </tr>)}
    </tbody></table></div>
    {lines.length > FIRST && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${lines.length}`}</button>}
  </>;
}

/** The column menu. It closes on Escape or a click outside. */
function Columns({ hidden, hide }: { hidden: string[]; hide: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);
  return <div className="menu" ref={box}>
    <button type="button" className="control" aria-expanded={open} onClick={() => setOpen(!open)}>Columns <span className="mute">{COLUMNS.length - hidden.length}/{COLUMNS.length}</span></button>
    {open && <div className="panel" role="group" aria-label="Columns to show">
      {COLUMNS.map(c => <label key={c.id}><input type="checkbox" checked={!hidden.includes(c.id)} onChange={() => hide(hidden.includes(c.id) ? hidden.filter(x => x !== c.id) : [...hidden, c.id])} />{c.name}</label>)}
      <div className="actions"><button type="button" onClick={() => hide([])}>Show all</button><button type="button" onClick={() => hide(START_HIDDEN)}>Reset</button></div>
    </div>}
  </div>;
}

export default function Wave3() {
  const [list, setList] = useState<Wave3List | null>(null), [err, setErr] = useState("");
  const [cap, setCap] = useState(String(DEFAULT_CAP)), [method, setMethod] = useState<Method>("big"), [dir, setDir] = useState<Dir>("up"), [hidden, setHidden] = useState<string[]>(START_HIDDEN), [sorts, setSorts] = useState<Sorts>(START_SORT);
  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setCap(saved); const off = JSON.parse(localStorage.getItem(HIDDEN) ?? "null"); if (Array.isArray(off)) setHidden(off.filter(x => COLUMNS.some(c => c.id === x))); const order = JSON.parse(localStorage.getItem(SORT) ?? "null"), ok = (x: any): x is Sort => typeof x?.up === "boolean" && [STOCK, ...COLUMNS].some(c => c.id === x.id); if (ok(order?.about) && ok(order?.started)) setSorts(order); } catch { /* storage can be blocked or hold something else */ }
    fetch("/api/wave3").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setList).catch(() => setErr("Could not load the wave 3 list."));
  }, []);
  const change = (v: string) => { setCap(v); try { localStorage.setItem(KEY, v); } catch { /* the limit still applies to this visit */ } };
  const hide = (ids: string[]) => { setHidden(ids); try { localStorage.setItem(HIDDEN, JSON.stringify(ids)); } catch { /* the choice still applies to this visit */ } };
  const order = (next: Sorts) => { setSorts(next); try { localStorage.setItem(SORT, JSON.stringify(next)); } catch { /* the order still applies to this visit */ } };
  if (err) return <div className="card dn">{err}</div>;
  if (!list) return <div className="card">Loading the wave 3 list…</div>;
  const min = Math.max(FLOOR, Number(cap) || 0), up = dir === "up", big = method === "big", { about, started } = pickRows(list.rows, method, min, dir);
  const count = (d: Dir) => { const x = pickRows(list.rows, method, min, d); return x.about.length + x.started.length; };
  const past = (big ? record.waves.big.daily : record.waves.daily)[`wave 3 possible|${dir}`], entry = record.buy["Elliott wave 3 entry"], random = record.buy["Random day (benchmark)"];
  const end = up ? "high" : "low";
  return <>
    <section className="card toolbar">
      <div className="heading"><h2>Wave 3 stocks</h2><span className="mute small">Daily chart · close of {day(list.asOf)} · {rs(list.scanned)} stocks scanned</span></div>
      <div className="controls">
        <div className="segments" role="group" aria-label="Direction">{([["up", "Rising"], ["down", "Falling"]] as const).map(([d, label]) => <button key={d} type="button" aria-pressed={dir === d} onClick={() => setDir(d)}>{label} <span>{count(d)}</span></button>)}</div>
        <label className="control">Market cap over ₹<input type="number" min={FLOOR} step={500} inputMode="numeric" aria-label="Lowest market cap in rupees crore" value={cap} onChange={e => change(e.target.value)} />cr</label>
        <label className="control">Wave count<select value={method} onChange={e => setMethod(e.target.value as Method)}>{VIEWS.map(([m, label]) => <option key={m} value={m}>{label}</option>)}</select></label>
        <Columns hidden={hidden} hide={hide} />
      </div>
      {Number(cap) < FLOOR && <div className="dn small">The scan starts at ₹{FLOOR} crore, so that limit is used.</div>}
      <p className="record"><b>Past record:</b> {past.reached}% of these {up ? "rising" : "falling"} counts passed the wave 1 {end} before failing, against {past.chance}% by chance{past.reached < past.chance && <b>, so this list did worse than chance</b>}. Candidates to study, not {up ? "buy" : "sell"} signals.</p>
    </section>
    <section className="card">
      <h2>About to start <span className="mute">{about.length}</span></h2>
      <p className="mute sub">Waves 1 and 2 look complete, with no close {up ? "above" : "below"} the wave 1 {end} yet.</p>
      <List key={dir + method} lines={about} hidden={hidden} sort={sorts.about} setSort={x => order({ ...sorts, about: x })} started={false} method={method} dir={dir} />
    </section>
    <section className="card">
      <h2>Just started <span className="mute">{started.length}</span></h2>
      <p className="mute sub">Closed {up ? "above" : "below"} the wave 1 {end} in the last {FRESH} trading days and still {up ? "above" : "below"} it.</p>
      <List key={dir + method} lines={started} hidden={hidden} sort={sorts.started} setSort={x => order({ ...sorts, started: x })} started method={method} dir={dir} />
    </section>
    <details className="card notes">
      <summary>How to read this list</summary>
      <dl>
        <dt>Sorting</dt><dd>Click a heading to sort, and again to reverse. {up ? "Breakout" : "Breakdown"}, first sign and stop sort by their distance from the price, and targets by the first one. Blanks stay last. Each list keeps its own order.</dd>
        <dt>Wave count</dt><dd>{big ? "The daily count each stock’s page shows first, read inside the weekly count. A stock is marked when its daily count does not fit the weekly one." : "Only the latest three finished swings, so it can differ from the bigger count on the stock’s page, shown in the last column."}</dd>
        <dt>{up ? "Breakout" : "Breakdown"}</dt><dd>The wave 1 {end}. A close {up ? "above" : "below"} it starts wave 3.</dd>
        {big && <><dt>First sign</dt><dd>The nearest swing {end} {up ? "above" : "below"} the price, an early hint before the {up ? "breakout" : "breakdown"}.</dd></>}
        <dt>Stop</dt><dd>The wave 2 {up ? "low" : "high"}. {big ? `The stock page keeps the count alive until price ${up ? "falls below" : "rises above"} the start of wave 1, which is ${up ? "lower" : "higher"} than this stop.` : `The count fails ${up ? "below" : "above"} it.`}</dd>
        <dt>Targets</dt><dd>Wave 3 at 1 and 1.618 times the size of wave 1. Average {up ? "upside" : "downside"} runs from the price to the middle of the two{up ? "" : ", and is blank when either is more than 60% below the price"}.</dd>
        <dt>Past record</dt><dd>{Math.round(100 * (1 - past.decided / past.n))}% of cases are left out, because neither level was reached within 120 trading days.{!big && up && ` In the 60 trading days after a breakout, stocks did ${Math.abs(entry.excess60)} points ${entry.excess60 < 0 ? "worse" : "better"} than the average stock, against ${Math.abs(random.excess60)} points ${random.excess60 < 0 ? "worse" : "better"} after a random day.`} The test used {rs(record.waves.stocks)} NSE and BSE stocks that are worth over ₹500 crore today, in a mostly rising market{up && ", which flatters the figures"}.</dd>
        <dt>Market cap</dt><dd>From NSE&rsquo;s daily file, or AMFI&rsquo;s half-year average for stocks listed only on BSE, moved by the price since.</dd>
        <dt>Coverage</dt><dd>Renewed on weekdays after the close. Not covered: stocks with under 100 days of prices, and BSE-only stocks that listed after June 2026 or have too few trades on record.</dd>
      </dl>
    </details>
    <p className="mute small">Not investment advice.</p>
  </>;
}
