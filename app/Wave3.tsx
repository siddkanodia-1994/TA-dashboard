"use client";
import { useEffect, useState } from "react";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";
import { FLOOR, FRESH, pickRows, type Line, type Method, type Reading, type Wave3List } from "@/lib/wave3";

const rs = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const VIEWS: [Method, string][] = [["big", "Bigger picture"], ["swing12", "12% swings"], ["swing8", "8% swings"]];
/** Rows shown before "Show all". */
const FIRST = 40;
const DEFAULT_CAP = 1000, KEY = "wave3-min-cap";
const STAGE: Record<Reading["stage"], string> = { turning: "no wave 1 yet", "wave 1": "wave 1 running", "wave 2": "wave 2 forming", "wave 3 possible": "wave 3 possible", "wave 3": "in wave 3", deep: "mostly given back", "wave 4": "wave 4 forming", "wave 5 possible": "wave 5 possible" };
const FIT: Record<Line["fit"], string> = { fits: "daily fits inside", refitted: "daily fits inside", conflict: "daily does not fit", unclear: "weekly gives no guide" };
const Read = ({ r }: { r: Reading | null }) => r ? <><span className={r.dir === "up" ? "up" : "dn"}>{r.dir === "up" ? "Up" : "Down"}</span><div className="mute small">{STAGE[r.stage]}</div></> : <>–</>;

function List({ lines, started, method, dir }: { lines: Line[]; started: boolean; method: Method; dir: "up" | "down" }) {
  const [all, setAll] = useState(false), big = method === "big", up = dir === "up", good = up ? "up" : "dn", bad = up ? "dn" : "up";
  if (!lines.length) return <p>No stock matches this limit.</p>;
  return <>
    <table className="wave3"><thead><tr><th>Stock</th><th>Market cap (₹ crore)</th><th>Price</th><th>{up ? "Breakout level" : "Breakdown level"}</th>{started ? <th>Started</th> : big && <th>First sign</th>}<th>Stop</th><th>Targets</th><th>Wave 2 gave back</th>{big ? <><th>Wave 1 shape</th><th>Weekly count</th></> : <th>Stock page count</th>}</tr></thead><tbody>
      {(all ? lines : lines.slice(0, FIRST)).map(r => {
        // As on the stock page, a target more than 60% below the price is not shown.
        const s = r.setup, targets = s.targets.filter(t => t >= r.price * 0.4), passed = s.targets.filter(t => up ? r.price >= t : r.price <= t).length;
        const toGo = (x: number) => `${Math.abs(100 * (x / r.price - 1)).toFixed(1)}% to go`;
        return <tr key={r.symbol}>
          <td><a href={`?s=${encodeURIComponent(r.symbol)}`}>{r.name}</a><div className="mute small">{r.symbol}</div>{r.demerged && <div className="dn small">Older prices scaled for a likely demerger. Check first.</div>}</td>
          <td>{rs(Math.round(r.mcap))}</td><td>₹{rs(r.price)}</td><td>₹{rs(s.breakout)}{!started && <div className="mute small">{r.away <= 0 ? "at the level" : toGo(s.breakout)}</div>}</td>
          {started ? <td>{s.days === 0 ? "Latest day" : `${s.days} trading day${s.days === 1 ? "" : "s"} ago`}<div className={`${good} small`}>{Math.abs(100 * (r.price / s.breakout - 1)).toFixed(1)}% {up ? "above breakout" : "below breakdown"}</div></td>
            : big && <td>{s.early == null ? "–" : <>₹{rs(s.early)}<div className="mute small">{toGo(s.early)}</div></>}</td>}
          <td>₹{rs(s.stop)}<div className={`${bad} small`}>{s.stop > r.price ? "+" : ""}{(100 * (s.stop / r.price - 1)).toFixed(1)}%</div></td>
          <td>{targets.length ? <>₹{targets.map(rs).join(" / ")}</> : <span className="mute">Too far to be useful</span>}{passed > 0 && <div className="mute small">{passed > 1 ? "both passed" : "first passed"}</div>}</td><td>{s.back.toFixed(0)}%</td>
          {big ? <><td>{s.five ? "Five waves" : <span className="mute">Not a clear five</span>}</td><td><Read r={r.weekly} /><div className={r.fit === "conflict" ? "dn small" : "mute small"}>{FIT[r.fit]}</div></td></> : <td><Read r={r.daily} /></td>}
        </tr>; })}
    </tbody></table>
    {lines.length > FIRST && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${lines.length}`}</button>}
  </>;
}

export default function Wave3() {
  const [list, setList] = useState<Wave3List | null>(null), [err, setErr] = useState("");
  const [cap, setCap] = useState(String(DEFAULT_CAP)), [method, setMethod] = useState<Method>("big"), [dir, setDir] = useState<"up" | "down">("up");
  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setCap(saved); } catch { /* storage can be blocked */ }
    fetch("/api/wave3").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setList).catch(() => setErr("Could not load the wave 3 list."));
  }, []);
  const change = (v: string) => { setCap(v); try { localStorage.setItem(KEY, v); } catch { /* the limit still applies to this visit */ } };
  if (err) return <div className="card dn">{err}</div>;
  if (!list) return <div className="card">Loading the wave 3 list…</div>;
  const min = Math.max(FLOOR, Number(cap) || 0), up = dir === "up", big = method === "big", { about, started } = pickRows(list.rows, method, min, dir);
  const count = (d: "up" | "down") => { const x = pickRows(list.rows, method, min, d); return x.about.length + x.started.length; };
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
      {Number(cap) < FLOOR && <div className="dn">The scan starts at ₹{FLOOR} crore, so that limit is used.</div>}
      <div className="mute">Prices: close of {day(list.asOf)}. {rs(list.scanned)} NSE and BSE stocks read. The list is renewed on weekdays after the close. {big ? "This is the daily count each stock’s page shows first, read inside the weekly count where one fits." : "This looks only at the latest three finished swings, so it can differ from the bigger count on the stock’s page, shown in the last column."}</div>
      <p className="warn">These are candidates to study, not {up ? "buy" : "sell"} signals. In past data, {up ? "upward" : "downward"} {big ? "counts" : "12% and 8% counts"} at the &ldquo;about to start&rdquo; stage passed the wave 1 {end} before failing {past.reached}% of the time, against {past.chance}% expected by chance.{past.reached < past.chance && <b> So this falling list has done worse than chance.</b>} That leaves out {Math.round(100 * (1 - past.decided / past.n))}% of cases, where neither happened within 120 trading days.{!big && up && ` In the 60 trading days after a breakout, stocks beat the average stock by ${entry.excess60} points, against ${random.excess60} after a random day.`} The test used today&rsquo;s Nifty 500 stocks in a mostly rising market{up && ", which flatters these figures"}. Smaller stocks were not tested.</p>
    </section>
    <section className="card">
      <h2>{up ? "Rising" : "Falling"}: about to start ({about.length})</h2>
      <p className="mute">Waves 1 and 2 look complete and price has turned {dir}, but it has not closed {up ? "above" : "below"} the wave 1 {end}. Nearest first.</p>
      <List key={dir + method} lines={about} started={false} method={method} dir={dir} />
    </section>
    <section className="card">
      <h2>{up ? "Rising" : "Falling"}: just started ({started.length})</h2>
      <p className="mute">Price closed {up ? "above" : "below"} the wave 1 {end} in the last {FRESH} trading days and is still {up ? "above" : "below"} it. Newest first.</p>
      <List key={dir + method} lines={started} started method={method} dir={dir} />
    </section>
    <div className="mute">Stop: the wave 2 {up ? "low" : "high"}. {big ? `First sign: the nearest swing ${end} ${up ? "above" : "below"} the price, an early hint before the ${up ? "breakout" : "breakdown"}. The stock page keeps the count alive until price ${up ? "falls below" : "rises above"} the start of wave 1, which is ${up ? "lower" : "higher"} than this stop.` : `The count fails ${up ? "below" : "above"} it.`} Targets: wave 3 at 1 and 1.618 times the size of wave 1. Market cap: from NSE&rsquo;s daily file, or AMFI&rsquo;s half-year average for stocks listed only on BSE, moved by the price since. Not covered: stocks with under 100 days of prices, and BSE-only stocks that listed after June 2026 or have too few trades on record. Not investment advice.</div>
  </>;
}
