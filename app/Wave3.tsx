"use client";
import { useEffect, useState } from "react";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";
import { FRESH, pickRows, type Line, type Method, type Reading, type Wave3List } from "@/lib/wave3";

const rs = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const VIEWS: [Method, string][] = [["big", "Bigger picture"], ["swing12", "12% swings"], ["swing8", "8% swings"]];
const DEFAULT_CAP = 1000, KEY = "wave3-min-cap";
const STAGE: Record<Reading["stage"], string> = { turning: "no wave 1 yet", "wave 1": "wave 1 running", "wave 2": "wave 2 forming", "wave 3 possible": "wave 3 possible", "wave 3": "in wave 3", deep: "mostly given back", "wave 4": "wave 4 forming", "wave 5 possible": "wave 5 possible" };
const FIT: Record<Line["fit"], string> = { fits: "daily fits inside", refitted: "daily fits inside", conflict: "daily does not fit", unclear: "weekly gives no guide" };
const Read = ({ r }: { r: Reading | null }) => r ? <><span className={r.dir === "up" ? "up" : "dn"}>{r.dir === "up" ? "Up" : "Down"}</span><div className="mute small">{STAGE[r.stage]}</div></> : <>–</>;

function List({ lines, started, method }: { lines: Line[]; started: boolean; method: Method }) {
  const big = method === "big";
  return (
    <table className="wave3"><thead><tr><th>Stock</th><th>Market cap (₹ crore)</th><th>Price</th><th>Breakout level</th>{started ? <th>Started</th> : big && <th>First sign</th>}<th>Stop</th><th>Targets</th><th>Wave 2 gave back</th>{big ? <><th>Wave 1 shape</th><th>Weekly count</th></> : <th>Stock page count</th>}</tr></thead><tbody>
      {lines.map(r => { const s = r.setup; return <tr key={r.symbol}>
        <td><a href={`?s=${encodeURIComponent(r.symbol)}`}>{r.name}</a><div className="mute small">{r.symbol}</div>{r.demerged && <div className="dn small">Older prices scaled for a likely demerger. Check first.</div>}</td>
        <td>{rs(Math.round(r.mcap!))}</td><td>₹{rs(r.price)}</td><td>₹{rs(s.breakout)}{!started && <div className="mute small">{r.away <= 0 ? "at the level" : `${r.away.toFixed(1)}% to go`}</div>}</td>
        {started ? <td>{s.days === 0 ? "Latest day" : `${s.days} trading day${s.days === 1 ? "" : "s"} ago`}<div className="up small">+{(100 * (r.price / s.breakout - 1)).toFixed(1)}% above breakout</div></td>
          : big && <td>{s.early == null ? "–" : <>₹{rs(s.early)}<div className="mute small">{(100 * (s.early / r.price - 1)).toFixed(1)}% to go</div></>}</td>}
        <td>₹{rs(s.stop)}<div className="dn small">{(100 * (s.stop / r.price - 1)).toFixed(1)}%</div></td>
        <td>₹{rs(s.targets[0])} / {rs(s.targets[1])}{r.price >= s.targets[0] && <div className="mute small">{r.price >= s.targets[1] ? "both passed" : "first passed"}</div>}</td><td>{s.back.toFixed(0)}%</td>
        {big ? <><td>{s.five ? "Five waves" : <span className="mute">Not a clear five</span>}</td><td><Read r={r.weekly} /><div className={r.fit === "conflict" ? "dn small" : "mute small"}>{FIT[r.fit]}</div></td></> : <td><Read r={r.daily} /></td>}
      </tr>; })}
    </tbody></table>
  );
}

export default function Wave3() {
  const [list, setList] = useState<Wave3List | null>(null), [err, setErr] = useState("");
  const [cap, setCap] = useState(String(DEFAULT_CAP)), [method, setMethod] = useState<Method>("big");
  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setCap(saved); } catch { /* storage can be blocked */ }
    fetch("/api/wave3").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setList).catch(() => setErr("Could not load the wave 3 list."));
  }, []);
  const change = (v: string) => { setCap(v); try { localStorage.setItem(KEY, v); } catch { /* the limit still applies to this visit */ } };
  if (err) return <div className="card dn">{err}</div>;
  if (!list) return <div className="card">Loading the wave 3 list…</div>;
  const min = Math.max(0, Number(cap) || 0), { about, started, unknownCap } = pickRows(list.rows, method, min);
  const w = record.waves.daily["wave 3 possible|up"], b = record.waves.big.daily["wave 3 possible|up"], entry = record.buy["Elliott wave 3 entry"], random = record.buy["Random day (benchmark)"];
  return <>
    <section className="card">
      <h2>Wave 3 stocks, daily chart</h2>
      <p><b>Draft:</b> this is a saved list from {day(list.asOf)}. It does not refresh yet.</p>
      <div className="filters">
        <label>Market cap above ₹ <input type="number" min={0} step={500} inputMode="numeric" value={cap} onChange={e => change(e.target.value)} /> crore</label>
        <div className="tabs" role="group" aria-label="Wave count">{VIEWS.map(([m, label]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{label}</button>)}</div>
      </div>
      <div className="mute">{list.scanned} Nifty 500 stocks scanned at the close of {day(list.asOf)}. {about.length + started.length} match.{unknownCap > 0 && ` ${unknownCap} more have no known market cap and are left out.`} {method === "big" ? "This is the daily count each stock’s page shows first, read inside the weekly count where one fits." : "This looks only at the latest three finished swings, so it can differ from the bigger count on the stock’s page, shown in the last column."}</div>
      <p className="warn">These are candidates to study, not buy signals. {method === "big"
        ? <>In past data, upward counts at the &ldquo;about to start&rdquo; stage passed the wave 1 high before failing {b.reached}% of the time, against {b.chance}% expected by chance. That leaves out {Math.round(100 * (1 - b.decided / b.n))}% of cases, where neither happened within 120 trading days.</>
        : <>In past data, 12% and 8% counts at the &ldquo;about to start&rdquo; stage passed the wave 1 high before failing {w.reached}% of the time, against {w.chance}% expected by chance. In the 60 trading days after a breakout, stocks beat the average stock by {entry.excess60} points, against {random.excess60} after a random day.</>} The tested stocks are today&rsquo;s Nifty 500 in a mostly rising market, which flatters these figures.</p>
    </section>
    <section className="card">
      <h2>About to start ({about.length})</h2>
      <p className="mute">Waves 1 and 2 look complete and price has turned up, but it has not closed above the wave 1 high. Nearest to breakout first.</p>
      {about.length ? <List lines={about} started={false} method={method} /> : <p>No stock matches this limit.</p>}
    </section>
    <section className="card">
      <h2>Just started ({started.length})</h2>
      <p className="mute">Price closed above the wave 1 high in the last {FRESH} trading days and is still above it. Newest first.</p>
      {started.length ? <List lines={started} started method={method} /> : <p>No stock matches this limit.</p>}
    </section>
    <div className="mute">Stop: the wave 2 low. {method === "big" ? "First sign: the nearest swing high above the price, an early hint before the breakout. The stock page keeps the count alive until price falls below the start of wave 1, which is lower than this stop." : "The count fails below it."} Targets: wave 3 at 1 and 1.618 times the size of wave 1. Market cap: latest price times the last reported share count. Not investment advice.</div>
  </>;
}
