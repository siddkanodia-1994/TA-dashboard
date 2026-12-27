"use client";
import { useEffect, useState } from "react";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";
import { FRESH, pickRows, type Line, type Method, type Wave3List } from "@/lib/wave3";

const rs = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 });
const NAMES: Record<Method, string> = { swing12: "12% swings", swing8: "8% swings", big: "Bigger picture" };
const DEFAULT_CAP = 1000, KEY = "wave3-min-cap";

function List({ lines, started }: { lines: Line[]; started: boolean }) {
  return (
    <table className="wave3"><thead><tr><th>Stock</th><th>Market cap (₹ crore)</th><th>Price</th><th>Breakout level</th><th>{started ? "Started" : "Still to rise"}</th><th>Stop</th><th>Targets</th><th>Wave 2 gave back</th><th>Found by</th></tr></thead><tbody>
      {lines.map(r => <tr key={r.symbol}>
        <td><a href={`?s=${encodeURIComponent(r.symbol)}`}>{r.name}</a><div className="mute small">{r.symbol}</div></td>
        <td>{rs(Math.round(r.mcap!))}</td><td>₹{rs(r.price)}</td><td>₹{rs(r.setup.breakout)}</td>
        <td>{started ? <>{r.setup.days === 0 ? "Latest day" : `${r.setup.days} trading day${r.setup.days === 1 ? "" : "s"} ago`}<div className="up small">+{(-100 * r.away / (100 + r.away)).toFixed(1)}% above breakout</div></> : r.away <= 0 ? "At the level" : `${r.away.toFixed(1)}%`}</td>
        <td>₹{rs(r.setup.stop)}<div className="dn small">{(100 * (r.setup.stop / r.price - 1)).toFixed(1)}%</div></td>
        <td>₹{rs(r.setup.targets[0])} / {rs(r.setup.targets[1])}{r.price >= r.setup.targets[0] && <div className="mute small">{r.price >= r.setup.targets[1] ? "both passed" : "first passed"}</div>}</td><td>{r.setup.back.toFixed(0)}%</td>
        <td>{r.methods.map(m => <div key={m} className="small">{NAMES[m]}</div>)}</td>
      </tr>)}
    </tbody></table>
  );
}

export default function Wave3() {
  const [list, setList] = useState<Wave3List | null>(null), [err, setErr] = useState("");
  const [cap, setCap] = useState(String(DEFAULT_CAP)), [swing, setSwing] = useState<"swing12" | "swing8">("swing12");
  useEffect(() => {
    try { const saved = localStorage.getItem(KEY); if (saved) setCap(saved); } catch { /* storage can be blocked */ }
    fetch("/api/wave3").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setList).catch(() => setErr("Could not load the wave 3 list."));
  }, []);
  const change = (v: string) => { setCap(v); try { localStorage.setItem(KEY, v); } catch { /* the limit still applies to this visit */ } };
  if (err) return <div className="card dn">{err}</div>;
  if (!list) return <div className="card">Loading the wave 3 list…</div>;
  const min = Math.max(0, Number(cap) || 0), { about, started, unknownCap } = pickRows(list.rows, swing, min);
  const w = record.waves.daily["wave 3 possible|up"], b = record.waves.big.daily["wave 3 possible|up"], entry = record.buy["Elliott wave 3 entry"], random = record.buy["Random day (benchmark)"];
  return <>
    <section className="card">
      <h2>Wave 3 stocks, daily chart</h2>
      <p><b>Draft:</b> this is a saved list from {day(list.asOf)}. It does not refresh yet.</p>
      <div className="filters">
        <label>Market cap above ₹ <input type="number" min={0} step={500} inputMode="numeric" value={cap} onChange={e => change(e.target.value)} /> crore</label>
        <div className="tabs" role="group" aria-label="Swing size">{(["swing12", "swing8"] as const).map(m => <button key={m} type="button" aria-pressed={swing === m} onClick={() => setSwing(m)}>{NAMES[m]}</button>)}</div>
      </div>
      <div className="mute">{list.scanned} Nifty 500 stocks scanned at the close of {day(list.asOf)}. {about.length + started.length} match.{unknownCap > 0 && ` ${unknownCap} more have no known market cap and are left out.`} 8% swings find waves earlier, but are noisier. The stock page tries 12% first, so its count can differ from an 8% row.</div>
      <p className="warn">These are candidates to study, not buy signals. In past data, 12% and 8% counts at the &ldquo;about to start&rdquo; stage broke out before the count failed {w.reached}% of the time, against {w.chance}% expected by chance. For the bigger picture it was {b.reached}% against {b.chance}%. In the 60 trading days after a breakout, stocks beat the average stock by {entry.excess60} points, against {random.excess60} after a random day. The tested stocks are today&rsquo;s Nifty 500, which flatters these figures.</p>
    </section>
    <section className="card">
      <h2>About to start ({about.length})</h2>
      <p className="mute">Waves 1 and 2 look complete and price has turned up, but it has not closed above the wave 1 high. Nearest to breakout first.</p>
      {about.length ? <List lines={about} started={false} /> : <p>No stock matches this limit.</p>}
    </section>
    <section className="card">
      <h2>Just started ({started.length})</h2>
      <p className="mute">Price closed above the wave 1 high in the last {FRESH} trading days and is still above it. Newest first.</p>
      {started.length ? <List lines={started} started /> : <p>No stock matches this limit.</p>}
    </section>
    <div className="mute">Stop: the wave 2 low, where this count fails. Targets: wave 3 at 1 and 1.618 times the size of wave 1. Market cap: latest price times the last reported share count. Not investment advice.</div>
  </>;
}
