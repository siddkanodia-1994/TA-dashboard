"use client";
import { useEffect, useState } from "react";
import type { Outcome, Scores, Tally } from "@/lib/score";
import record from "@/lib/record.json";
import { day } from "@/lib/explain";

const NAME = (t: Pick<Tally, "kind" | "group">) => (t.kind === "levels" ? `Daily levels (rules ${t.group})` : `Wave 3, ${t.group === "up" ? "rising" : "falling"}`);
const GOAL = (k: Tally["kind"]) => (k === "levels" ? "Target 1" : "Wave 1 end");
const WORDS: Record<Outcome, string> = { hit: "Reached", failed: "Failed", "never confirmed": "Never confirmed", expired: "Ran out of time", open: "Open", waiting: "Open" };
const monthOf = (m: string) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const dueOn = (m: string) => { const t = new Date(`${m}-01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); return day(t.toISOString().slice(0, 10)); };
/** Fewer decided calls than this say little. */
const FEW = 30, SHOWN = 100;
/** Past share for the same question, from the backtest. */
const PAST: Record<Tally["kind"], { hit: number; chance: number } | null> = { levels: { hit: record.levels.confirmed.hit1, chance: record.levels.confirmed.randomHit1 }, wave3: null };

export default function Score() {
  const [data, setData] = useState<Scores | null>(null), [err, setErr] = useState(""), [month, setMonth] = useState("");
  useEffect(() => { fetch("/api/scores").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setData).catch(() => setErr("Could not load the scores.")); }, []);
  if (err) return <div className="card dn">{err}</div>;
  if (!data) return <div className="card">Loading the scores…</div>;
  const s = data.scores.find(x => x.month === month) ?? data.scores[0], levels = [...(s?.tallies ?? [])].sort((a, b) => a.kind.localeCompare(b.kind) || b.group.localeCompare(a.group, "en", { numeric: true }));
  return <>
    <section className="card score">
      <h2>Call score{s && <span>All saved calls, prices up to the end of {monthOf(s.month)}</span>}</h2>
      {!s && <p><b>No score yet.</b> The first one covers {monthOf(data.next)} and is due on the evening of {dueOn(data.next)}.</p>}
      {data.waiting && !s && <p className="mute">Saved so far: daily levels for {data.waiting.levels} stocks, and {data.waiting.wave3} stocks waiting for wave 3 on the latest list.</p>}
      {data.scores.length > 1 && <div className="tabs">{data.scores.map(x => <button key={x.month} type="button" aria-pressed={x === s} onClick={() => setMonth(x.month)}>{monthOf(x.month)}</button>)}</div>}
      {s && <div className="scroll"><table>
        <thead><tr><th>Calls</th><th>Saved</th><th>Decided</th><th>Reached goal</th><th>By chance</th><th>Backtest</th><th>Never confirmed</th><th>Out of time</th><th>Still open</th></tr></thead>
        <tbody>{levels.map(t => { const n = t.hit + t.failed, past = PAST[t.kind]; return <tr key={NAME(t)}><td><b>{NAME(t)}</b><div className="mute small">Goal: {GOAL(t.kind).toLowerCase()}</div></td><td>{t.n}</td><td>{n}{n > 0 && n < FEW && <span className="mute"> (too few)</span>}</td><td><b>{n ? `${Math.round((100 * t.hit) / n)}%` : "–"}</b></td><td>{t.chance == null ? "–" : `${t.chance}%`}</td><td>{past ? `${past.hit}%` : "–"}</td><td>{t.kind === "levels" ? t.neverConfirmed : "–"}</td><td>{t.expired}</td><td>{t.open}</td></tr>; })}</tbody>
      </table></div>}
      {s && s.unread > 0 && <p className="mute small">{s.unread} saved calls are left out, because their prices could not be read.</p>}
      {s && <p className="mute small">Next score: {monthOf(data.next)}, on the evening of {dueOn(data.next)}.</p>}
    </section>
    {s && <section className="card score">
      <h2>Decided in {monthOf(s.month)} <span>{s.decided.length}</span></h2>
      {!s.decided.length ? <p>No call was decided in this month.</p> : <div className="scroll"><table>
        <thead><tr><th>Stock</th><th>Call</th><th>Saved on</th><th>Decided on</th><th>Result</th></tr></thead>
        <tbody>{s.decided.slice(0, SHOWN).map(d => <tr key={d.kind + d.group + d.symbol + d.date}><td><a href={`?s=${encodeURIComponent(d.symbol)}`}>{d.name}</a></td><td>{NAME(d)}</td><td>{day(d.date)}</td><td>{day(d.on)}</td><td><span className={`tag ${d.outcome === "hit" ? "good" : d.outcome === "failed" ? "bad" : "flat"}`}>{WORDS[d.outcome]}</span></td></tr>)}</tbody>
      </table></div>}
      {s.decided.length > SHOWN && <p className="mute small">The latest {SHOWN} are listed.</p>}
    </section>}
    <details className="card notes">
      <summary>How calls are scored</summary>
      <dl>
        <dt>Daily levels</dt><dd>Saved each day someone opens a stock, so they cover only the stocks you look at. After a close above confirmation, the call reaches its goal if price touches target 1 before it falls below primary support. A close below support first, or 60 trading days without confirmation, counts as never confirmed.</dd>
        <dt>Wave 3</dt><dd>Every stock waiting for its wave 3 on the evening list, all sizes above ₹500 crore. It reaches its goal if price passes the wave 1 end before the wave 2 end, within 120 trading days.</dd>
        <dt>One call at a time</dt><dd>A stock seen again while its call is still open is not counted twice.</dd>
        <dt>By chance</dt><dd>How often a price moving at random would reach the goal first from the same distances. A useful rule does better than this.</dd>
        <dt>Backtest</dt><dd>The result for the same question on past prices, where random days gave {PAST.levels!.chance}%. Its stop differs slightly when support is very close.</dd>
        <dt>Too few</dt><dd>Under {FEW} decided calls, the percentage is mostly luck. Early scores also lean towards quick results, because slow calls are still open.</dd>
      </dl>
    </details>
  </>;
}
